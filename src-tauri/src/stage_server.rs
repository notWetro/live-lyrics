//! Stage view over the local network: a small HTTP + WebSocket server inside the desktop app.
//! Musicians open `http://<this computer>:<port>` on a tablet or phone and get the stage view.
//! Read-only: devices receive frames and can never control the show. No internet involved.
//! Kept free of Tauri types so it can be compiled and tested on its own.

use std::{
    net::{IpAddr, Ipv4Addr, UdpSocket},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State, Query,
    },
    http::{header, StatusCode, Uri},
    response::{IntoResponse, Redirect, Response},
    routing::get,
    Router,
};
use serde::{Deserialize, Serialize};
use tokio::{net::TcpListener, sync::watch, task::JoinHandle};

/// Looks up a file of the built app: path ("/assets/x.js") -> (bytes, mime type).
pub type AssetFn = Arc<dyn Fn(&str) -> Option<(Vec<u8>, String)> + Send + Sync>;

/// Invoked when an authorized device sends a whitelisted slide command ("next" | "prev")
/// while remote slide control is explicitly enabled by the host.
pub type CommandFn = Arc<dyn Fn(&'static str) + Send + Sync>;

/// The only page devices may open; everything else of the app stays private to this computer.
pub const STAGE_PATH: &str = "/remote/stage";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StageStatus {
    pub running: bool,
    pub port: u16,
    /// IPv4 addresses of this computer on the local network, most likely one first.
    pub addresses: Vec<String>,
    /// Devices currently connected.
    pub clients: usize,
    /// Whether paired devices may send Next/Prev slide commands. Off by default.
    pub remote_control: bool,
}

#[derive(Clone)]
struct Ctx {
    frames: watch::Sender<Arc<str>>,
    stop: watch::Receiver<bool>,
    assets: AssetFn,
    token: Arc<str>,
    remote_control: Arc<AtomicBool>,
    on_command: CommandFn,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
enum RemoteCommand {
    Next,
    Prev,
}

fn parse_remote_command(raw: &str) -> Option<&'static str> {
    if raw.len() > 256 {
        return None;
    }
    match serde_json::from_str::<RemoteCommand>(raw).ok()? {
        RemoteCommand::Next => Some("next"),
        RemoteCommand::Prev => Some("prev"),
    }
}

struct Running {
    port: u16,
    token: Arc<str>,
    task: JoinHandle<()>,
    stop: watch::Sender<bool>,
}

pub struct StageServer {
    /// Latest stage frame (JSON). Lives as long as the app, so a device that connects later
    /// immediately gets what is on stage right now.
    frames: watch::Sender<Arc<str>>,
    remote_control: Arc<AtomicBool>,
    running: Option<Running>,
}

impl Default for StageServer {
    fn default() -> Self {
        Self::new()
    }
}

impl StageServer {
    pub fn new() -> Self {
        let (frames, _) = watch::channel(Arc::<str>::from(""));
        Self { frames, remote_control: Arc::new(AtomicBool::new(false)), running: None }
    }

    pub fn publish(&self, frame: String) {
        self.frames.send_replace(Arc::from(frame));
    }

    pub fn set_remote_control(&self, enabled: bool) {
        self.remote_control.store(enabled, Ordering::Release);
    }

    pub fn status(&self) -> StageStatus {
        StageStatus {
            running: self.running.is_some(),
            port: self.running.as_ref().map_or(0, |r| r.port),
            addresses: local_addresses(),
            clients: if self.running.is_some() { self.frames.receiver_count() } else { 0 },
            remote_control: self.remote_control.load(Ordering::Acquire),
        }
    }

    pub async fn start(
        &mut self,
        port: u16,
        token: String,
        assets: AssetFn,
        on_command: CommandFn,
    ) -> Result<(), String> {
        if token.len() < 32 { return Err("A pairing token is required".to_string()); }
        if self.running.as_ref().is_some_and(|r| r.port == port && r.token.as_ref() == token.as_str()) {
            return Ok(());
        }
        self.stop().await;
        let listener = TcpListener::bind((Ipv4Addr::UNSPECIFIED, port))
            .await
            .map_err(|e| format!("Port {port} cannot be used: {e}"))?;
        let (stop, stop_rx) = watch::channel(false);
        let token: Arc<str> = Arc::from(token);
        let ctx = Ctx {
            frames: self.frames.clone(),
            stop: stop_rx,
            assets,
            token: token.clone(),
            remote_control: self.remote_control.clone(),
            on_command,
        };
        let app = Router::new().route("/ws", get(ws)).fallback(page).with_state(ctx);
        let task = tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        self.running = Some(Running { port, token, task, stop });
        Ok(())
    }

    pub async fn stop(&mut self) {
        self.remote_control.store(false, Ordering::Release);
        if let Some(r) = self.running.take() {
            let _ = r.stop.send(true);
            r.task.abort();
            let _ = r.task.await;
        }
    }
}

#[derive(Deserialize)]
struct Pairing { token: Option<String> }
async fn ws(State(ctx): State<Ctx>, Query(pairing): Query<Pairing>, upgrade: WebSocketUpgrade) -> Response {
    if pairing.token.as_deref() != Some(ctx.token.as_ref()) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    upgrade.on_upgrade(move |socket| client(socket, ctx))
}

async fn send_frame(socket: &mut WebSocket, frame: &str) -> bool {
    frame.is_empty() || socket.send(Message::Text(frame.to_owned().into())).await.is_ok()
}

async fn client(mut socket: WebSocket, ctx: Ctx) {
    let mut frames = ctx.frames.subscribe();
    let mut stop = ctx.stop.clone();
    let current = frames.borrow_and_update().clone();
    if !send_frame(&mut socket, &current).await {
        return;
    }
    let mut ping = tokio::time::interval_at(
        tokio::time::Instant::now() + Duration::from_secs(15),
        Duration::from_secs(15),
    );
    ping.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    let mut awaiting_pong = false;
    let mut last_command = Instant::now() - Duration::from_secs(1);
    loop {
        tokio::select! {
            changed = frames.changed() => {
                if changed.is_err() { break; }
                let frame = frames.borrow_and_update().clone();
                if !send_frame(&mut socket, &frame).await { break; }
            }
            _ = stop.changed() => break,
            // Notices devices that went to sleep or left the network.
            _ = ping.tick() => {
                if awaiting_pong { break; }
                if socket.send(Message::Ping(Vec::new().into())).await.is_err() { break; }
                awaiting_pong = true;
            }
            // Read-only by default; accepts whitelisted Next/Prev only when host enables remote control.
            msg = socket.recv() => match msg {
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                Some(Ok(Message::Pong(_))) => { awaiting_pong = false; }
                Some(Ok(Message::Text(text))) => {
                    awaiting_pong = false;
                    if ctx.remote_control.load(Ordering::Acquire)
                        && last_command.elapsed() >= Duration::from_millis(120)
                    {
                        if let Some(cmd) = parse_remote_command(&text) {
                            last_command = Instant::now();
                            (ctx.on_command)(cmd);
                        }
                    }
                }
                Some(Ok(_)) => { awaiting_pong = false; }
            },
        }
    }
}

async fn page(State(ctx): State<Ctx>, uri: Uri) -> Response {
    let path = uri.path();
    if path == "/" {
        return Redirect::temporary(STAGE_PATH).into_response();
    }
    let html = path.trim_end_matches('/') == STAGE_PATH;
    // Only real files (with an extension) besides the stage page; never the control app's pages.
    let is_file = path.starts_with("/stage-client/assets/") && path.rsplit('/').next().is_some_and(|name| name.contains('.'));
    if !html && (!is_file || path.contains("..") || path.ends_with(".html")) {
        return StatusCode::NOT_FOUND.into_response();
    }
    match (ctx.assets)(if html { "/stage-client/index.html" } else { path }) {
        // An asset lookup may fall back to the app page for unknown files: do not pass that on.
        Some((_, mime)) if !html && mime.starts_with("text/html") => StatusCode::NOT_FOUND.into_response(),
        Some((bytes, mime)) => (
            [
                (header::CONTENT_TYPE, mime),
                (header::CACHE_CONTROL, (if html { "no-store" } else { "public, max-age=3600" }).to_string()),
            ],
            bytes,
        )
            .into_response(),
        None if html => (
            StatusCode::SERVICE_UNAVAILABLE,
            "The stage view is only included in the installed Live Lyrics app, not in development mode.",
        )
            .into_response(),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

fn is_virtual_interface(name: &str, ip: Ipv4Addr) -> bool {
    let lower = name.to_ascii_lowercase();
    let virtual_name = [
        "docker", "br-", "veth", "vmnet", "vbox", "utun", "tun", "tap",
        "tailscale", "wg", "bridge", "awdl", "llw", "anpi", "virbr",
    ]
    .iter()
    .any(|prefix| lower.starts_with(prefix));
    let [a, b, _, _] = ip.octets();
    // 100.64.0.0/10 (RFC 6598 CGNAT, used by Tailscale/VPNs)
    let is_cgnat = a == 100 && (64..=127).contains(&b);
    virtual_name || is_cgnat
}

/// IPv4 addresses other devices on the network can reach, the default route's LAN address first.
pub fn local_addresses() -> Vec<String> {
    // Connecting a UDP socket sends nothing; it only asks the OS which address it would use.
    let primary = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0))
        .and_then(|s| s.connect((Ipv4Addr::new(192, 0, 2, 1), 9)).and_then(|_| s.local_addr()))
        .ok()
        .map(|a| a.ip());
    let mut list: Vec<(bool, Ipv4Addr)> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|i| match i.ip() {
            IpAddr::V4(ip) if !ip.is_loopback() && !ip.is_link_local() && !ip.is_unspecified() => {
                Some((is_virtual_interface(&i.name, ip), ip))
            }
            _ => None,
        })
        .collect();
    // Prefer real (non-virtual) LAN interfaces; keep virtual ones as fallback if no LAN interface exists.
    if list.iter().any(|(virt, _)| !*virt) {
        list.retain(|(virt, _)| !*virt);
    }
    list.sort_by_key(|(virt, ip)| (*virt, Some(IpAddr::V4(*ip)) != primary, !ip.is_private(), ip.octets()));
    let mut ips: Vec<Ipv4Addr> = list.into_iter().map(|(_, ip)| ip).collect();
    ips.dedup();
    ips.into_iter().map(|ip| ip.to_string()).collect()
}
