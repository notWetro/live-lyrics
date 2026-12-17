// Compiled in a temporary crate by check-stage-server.py; tests the same server without GTK/Tauri.
#[path = "STAGE_SERVER_SOURCE"]
mod stage_server;
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, BufReader};

fn mime(p: &str) -> &'static str {
    match p.rsplit('.').next().unwrap_or("") {
        "html" => "text/html", "js" => "text/javascript", "css" => "text/css", "woff2" => "font/woff2",
        "svg" => "image/svg+xml", _ => "application/octet-stream",
    }
}
#[tokio::main]
async fn main() {
    let dir = std::env::args().nth(1).unwrap();
    let port: u16 = std::env::args().nth(2).unwrap().parse().unwrap();
    let assets: stage_server::AssetFn = Arc::new(move |path: &str| {
        match std::fs::read(format!("{dir}{path}")) {
            Ok(b) => Some((b, mime(path).to_string())),
            Err(_) => std::fs::read(format!("{dir}/stage-client/index.html")).ok().map(|b| (b, "text/html".to_string())),
        }
    });
    let on_command: stage_server::CommandFn = Arc::new(|cmd| {
        println!("{}", serde_json::json!({ "command": cmd }));
    });
    let mut server = stage_server::StageServer::new();
    let mut token = "test-pairing-token-not-a-secret-123456".to_string();
    server.start(port, token.clone(), assets.clone(), on_command.clone()).await.unwrap();
    println!("{}", serde_json::to_string(&server.status()).unwrap());
    let mut lines = BufReader::new(tokio::io::stdin()).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        if let Some(json) = line.strip_prefix("pub ") { server.publish(json.to_string()); }
        else if line == "remote on" { server.set_remote_control(true); }
        else if line == "remote off" { server.set_remote_control(false); }
        else if line == "stop" { server.stop().await; }
        else if line == "start" { server.start(port, token.clone(), assets.clone(), on_command.clone()).await.unwrap(); }
        else if line == "rotate" { server.stop().await; token.push('x'); server.start(port, token.clone(), assets.clone(), on_command.clone()).await.unwrap(); }
        else if line == "conflict" {
            let mut other = stage_server::StageServer::new();
            assert!(other.start(port, token.clone(), assets.clone(), on_command.clone()).await.is_err());
        }
        println!("{}", serde_json::to_string(&server.status()).unwrap());
    }
}
