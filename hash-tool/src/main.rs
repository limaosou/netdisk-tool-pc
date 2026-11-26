//! 本地大文件哈希引擎：单遍 IO 同时算 MD5 + SHA1，用于生成夸克秒传链接。
//!
//! 输入（stdin，每行一个 JSON 字符串 = 一个文件路径）：
//!   "D:\\电影.mp4"
//! 输出（stdout，每行一个 JSON 对象）：
//!   {"ok":true,"path":"...","name":"电影.mp4","size":2147483648,"md5":"...","sha1":"..."}
//!   {"ok":false,"path":"...","name":"...","error":"..."}
//! 进度（stderr，每处理约 256MB 打一行，主进程据此刷新 UI）：
//!   progress <已完成字节> <总字节>
//!
//! 设计要点：
//!  - 流式分块读（8MB），内存占用恒定，10GB 文件也不会吃爆内存
//!  - 单遍 IO 同时喂两个 hasher，磁盘只读一次（这是比 certutil 跑两遍快一倍的关键）
//!  - JSON 行协议：路径含中文/空格/引号都不会解析错

use std::fs::File;
use std::io::{self, BufRead, Read, Write};

use md5::{Digest, Md5};
use sha1::Sha1;

const CHUNK: usize = 8 * 1024 * 1024;
const PROGRESS_STEP: u64 = 256 * 1024 * 1024;

fn hex(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        s.push_str(&format!("{:02x}", b));
    }
    s
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

fn emit(s: &str) {
    let stdout = io::stdout();
    let mut lock = stdout.lock();
    let _ = writeln!(lock, "{}", s);
    let _ = lock.flush();
}

fn hash_one(path: &str) -> Result<(u64, String, String), String> {
    let mut f = File::open(path).map_err(|e| format!("无法打开文件：{}", e))?;
    let total = f.metadata().map(|m| m.len()).unwrap_or(0);
    let mut md5 = Md5::new();
    let mut sha1 = Sha1::new();
    let mut buf = vec![0u8; CHUNK];
    let mut done: u64 = 0;
    let mut next_report = PROGRESS_STEP;
    loop {
        let n = f.read(&mut buf).map_err(|e| format!("读取失败：{}", e))?;
        if n == 0 {
            break;
        }
        md5.update(&buf[..n]);
        sha1.update(&buf[..n]);
        done += n as u64;
        if done >= next_report {
            let _ = writeln!(io::stderr(), "progress {} {}", done, total);
            next_report = done + PROGRESS_STEP;
        }
    }
    Ok((done, hex(&md5.finalize()), hex(&sha1.finalize())))
}

fn main() {
    let stdin = io::stdin();
    for line in stdin.lock().lines() {
        let line = match line {
            Ok(l) => l,
            Err(_) => break,
        };
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let path: String = match serde_json::from_str(line) {
            Ok(p) => p,
            Err(_) => {
                emit("{\"ok\":false,\"path\":\"\",\"name\":\"\",\"error\":\"参数格式错误\"}");
                continue;
            }
        };
        let name = std::path::Path::new(&path)
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        match hash_one(&path) {
            Ok((size, md5, sha1)) => emit(&format!(
                "{{\"ok\":true,\"path\":\"{}\",\"name\":\"{}\",\"size\":{},\"md5\":\"{}\",\"sha1\":\"{}\"}}",
                json_escape(&path),
                json_escape(&name),
                size,
                md5,
                sha1
            )),
            Err(e) => emit(&format!(
                "{{\"ok\":false,\"path\":\"{}\",\"name\":\"{}\",\"error\":\"{}\"}}",
                json_escape(&path),
                json_escape(&name),
                json_escape(&e)
            )),
        }
    }
}
