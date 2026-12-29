# /// script
# requires-python = ">=3.12"
# ///
"""Gera o .env de producao (se ausente) e gerencia a stack Docker Compose da raiz."""

import argparse
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / ".env"
COMPOSE_FILE = ROOT / "compose.yaml"
CREATE_ENV_SCRIPT = ROOT / "backend" / "create_env.py"
COMPOSE_REQUIRED_ENV_DEFAULTS = {
    "POSTGRES_USER": "fastprinter",
    "POSTGRES_PASSWORD": "placeholder",
    "POSTGRES_DB": "fastprinter",
    "SECRET_KEY": "placeholder",
    "ADMIN_INITIAL_PASSWORD": "placeholder",
}


def run(cmd: list[str], env: dict[str, str] | None = None) -> None:
    result = subprocess.run(cmd, cwd=ROOT, env=env, check=False)
    if result.returncode != 0:
        sys.exit(result.returncode)


def ensure_env(admin: str | None, extra_vars: list[str], regen: bool, use_pt: bool) -> None:
    if ENV_FILE.exists() and not regen:
        print(f"Usando {ENV_FILE.name} existente (use --regen-env para recriar).")
        return

    cmd = [sys.executable, str(CREATE_ENV_SCRIPT), "--prod", "-p", str(ENV_FILE), "-n"]
    if admin is not None:
        cmd.extend(["--admin", admin])
    if use_pt and not any(v.split("=", 1)[0] == "INIT_DB_LANG" for v in extra_vars):
        cmd.extend(["-v", "INIT_DB_LANG=pt"])
    for var in extra_vars:
        cmd.extend(["-v", var])

    run(cmd)
    if admin is None:
        print("ADMIN_INITIAL_PASSWORD gerada aleatoriamente em .env (login: fastprinter_admin).")


def confirm_trash() -> bool:
    print("ATENCAO: Isso vai remover containers, redes, volumes (banco de dados e Redis) e imagens deste projeto.")
    try:
        answer = input("Tem certeza que deseja continuar? [y/N]: ").strip().lower()
    except (EOFError, KeyboardInterrupt):
        print()
        return False
    return answer in {"y", "yes"}


def trash_docker() -> None:
    if not confirm_trash():
        print("Operacao cancelada.")
        return

    cmd = ["docker", "compose", "-f", str(COMPOSE_FILE)]
    env = None
    if ENV_FILE.exists():
        cmd.extend(["--env-file", str(ENV_FILE)])
    else:
        env = {**COMPOSE_REQUIRED_ENV_DEFAULTS, **os.environ}

    cmd.extend(["down", "--volumes", "--rmi", "all", "--remove-orphans"])
    run(cmd, env=env)


def main() -> None:
    parser = argparse.ArgumentParser(description="Sobe a stack completa FastPrinterApi (Docker Compose + Nginx).")
    parser.add_argument(
        "--admin", type=str, default=None, metavar="PASSWORD", help="Senha inicial do fastprinter_admin"
    )
    parser.add_argument(
        "-p", "--pt", action="store_true", help="Inicializa o banco de dados em portugues (init_db.py -p)"
    )
    parser.add_argument("-v", "--var", action="append", default=[], metavar="KEY=VALUE", help="Override para o .env")
    parser.add_argument("--regen-env", action="store_true", help="Recria o .env mesmo se ja existir")
    parser.add_argument("--env-only", action="store_true", help="Apenas gera/valida o .env sem rodar o Docker")
    parser.add_argument("--no-build", action="store_true", help="Nao passa --build ao docker compose up")
    parser.add_argument("--down", action="store_true", help="Derruba os containers")
    parser.add_argument(
        "--trash",
        action="store_true",
        help="Remove containers, redes, volumes e imagens Docker do projeto (pede confirmacao)",
    )
    parser.add_argument("--ps", action="store_true", help="Mostra status dos containers")
    parser.add_argument("--logs", action="store_true", help="Acompanha logs dos containers")
    args = parser.parse_args()

    if args.trash:
        trash_docker()
        return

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

    ensure_env(args.admin, args.var, args.regen_env, args.pt)
    if args.env_only:
        return

    run_env = {**os.environ, "INIT_DB_LANG": "pt"} if args.pt else None
    if not args.no_build:
        run([*compose_cmd, "stop", "nginx"], env=run_env)
        run([*compose_cmd, "rm", "-f", "nginx"], env=run_env)
        run([*compose_cmd, "build", "--no-cache"], env=run_env)
        run([*compose_cmd, "up", "-d", "--force-recreate", "--remove-orphans"], env=run_env)
    else:
        run([*compose_cmd, "up", "-d"], env=run_env)


if __name__ == "__main__":
    main()
