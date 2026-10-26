#!/usr/bin/env python3
"""Add only the gateway path to the existing geo site, validate, then reload.
Run as root on the inventoried Singapore host. No secrets read or printed.
"""
import datetime
import pathlib
import shutil
import subprocess

path = pathlib.Path('/opt/migao-vn/Caddyfile')
old = path.read_text()
before = 'geo.43.156.236.227.sslip.io {\n\treverse_proxy 127.0.0.1:8088\n}'
after = '''geo.43.156.236.227.sslip.io {
    handle_path /polaris-ai/* {
        reverse_proxy 127.0.0.1:8788 {
            flush_interval -1
        }
    }
    handle {
        reverse_proxy 127.0.0.1:8088
    }
}'''
if '/polaris-ai/*' in old:
    raise SystemExit('Gateway route already exists; inspect instead of overwriting')
if old.count(before) != 1:
    raise SystemExit('Caddy configuration differs from inventory; inspect before editing')
stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
backup = path.with_name(f'Caddyfile.polaris-backup-{stamp}')
shutil.copy2(path, backup)
candidate = path.with_name(f'Caddyfile.polaris-candidate-{stamp}')
candidate.write_text(old.replace(before, after))
container_candidate = f'/tmp/Caddyfile.polaris-{stamp}'
subprocess.run(['docker', 'cp', str(candidate), f'migao-origin-tls:{container_candidate}'], check=True)
try:
    subprocess.run(['docker', 'exec', 'migao-origin-tls', 'caddy', 'validate', '--config', container_candidate, '--adapter', 'caddyfile'], check=True)
    # Preserve the inode: this is an existing single-file read-only Docker bind mount.
    try:
        path.write_text(candidate.read_text())
        subprocess.run(['docker', 'exec', 'migao-origin-tls', 'caddy', 'reload', '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile'], check=True)
    except BaseException:
        path.write_text(backup.read_text())
        subprocess.run(['docker', 'exec', 'migao-origin-tls', 'caddy', 'reload', '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile'], check=True)
        raise
finally:
    subprocess.run(['docker', 'exec', 'migao-origin-tls', 'rm', '-f', container_candidate], check=False)
    candidate.unlink(missing_ok=True)
print(f'Caddy reloaded. Backup: {backup}')
