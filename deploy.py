# /// script
# requires-python = ">=3.12"
# ///
"""Gera o .env de producao (se ausente) e gerencia a stack Docker Compose da raiz."""

import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / ".env"
COMPOSE_FILE = ROOT / "compose.yaml"
CREATE_ENV_SCRIPT = ROOT / "backend" / "create_env.py"


def run(cmd: list[str]) -> None:
    result = subprocess.run(cmd, cwd=ROOT, check=False)
    if result.returncode != 0:
        sys.exit(result.returncode)


def ensure_env(admin: str | None, extra_vars: list[str], regen: bool) -> None:
    if ENV_FILE.exists() and not regen:
        print(f"Usando {ENV_FILE.name} existente (use --regen-env para recriar).")
        return

    cmd = [sys.executable, str(CREATE_ENV_SCRIPT), "--prod", "-p", str(ENV_FILE), "-n"]
    if admin is not None:
        cmd.extend(["--admin", admin])
    for var in extra_vars:
        cmd.extend(["-v", var])

    run(cmd)
    if admin is None:
        print("ADMIN_INITIAL_PASSWORD gerada aleatoriamente em .env (login: fastprinter_admin).")


def main() -> None:
    parser = argparse.ArgumentParser(description="Sobe a stack completa FastPrinterApi (Docker Compose + Nginx).")
    parser.add_argument(
        "--admin", type=str, default=None, metavar="PASSWORD", help="Senha inicial do fastprinter_admin"
    )
    parser.add_argument("-v", "--var", action="append", default=[], metavar="KEY=VALUE", help="Override para o .env")
    parser.add_argument("--regen-env", action="store_true", help="Recria o .env mesmo se ja existir")
    parser.add_argument("--env-only", action="store_true", help="Apenas gera/valida o .env sem rodar o Docker")
    parser.add_argument("--no-build", action="store_true", help="Nao passa --build ao docker compose up")
    parser.add_argument("--down", action="store_true", help="Derruba os containers")
    parser.add_argument("--ps", action="store_true", help="Mostra status dos containers")
    parser.add_argument("--logs", action="store_true", help="Acompanha logs dos containers")
    args = parser.parse_args()

    compose_cmd = ["docker", "compose", "-f", str(COMPOSE_FILE), "--env-file", str(ENV_FILE)]

    if args.down:
        run([*compose_cmd, "down"])
        return
    if args.ps:
        run([*compose_cmd, "ps"])
        return
    if args.logs:
        run([*compose_cmd, "logs", "-f"])
        return

    ensure_env(args.admin, args.var, args.regen_env)
    if args.env_only:
        return

    up_cmd = [*compose_cmd, "up", "-d"]
    if not args.no_build:
        up_cmd.append("--build")
    run(up_cmd)


if __name__ == "__main__":
    main()
