import argparse
import secrets
import string


def generate_random_code(length: int = 8) -> str:
    characters = string.ascii_letters + string.digits
    code = "".join(secrets.choice(characters) for _ in range(length))
    return code


def create_env(variables: dict, env_file_path: str = ".env"):
    with open(env_file_path, "w", encoding="utf-8") as f:
        for key, value in variables.items():
            f.write(f"{key}={value}\n")
    print(f"Environment file created at {env_file_path}")


def build_default_variables(prod: bool, admin_password: str | None) -> dict[str, str]:
    if prod:
        return {
            "APP_PORT": "8088",
            "POSTGRES_USER": "fastprinter",
            "POSTGRES_PASSWORD": generate_random_code(32),
            "POSTGRES_DB": "fastprinter",
            "SECRET_KEY": generate_random_code(64),
            "JWT_ALGORITHM": "HS256",
            "ACCESS_TOKEN_EXPIRE_MINUTES": "30",
            "REFRESH_TOKEN_EXPIRE_DAYS": "7",
            "ADMIN_INITIAL_PASSWORD": admin_password if admin_password is not None else generate_random_code(24),
            "INIT_DB_LANG": "en",
            "PRINTER_MAINTENANCE_BATCH_SIZE": "100",
            "TIMEZONE": "America/Sao_Paulo",
            "CORS_ORIGINS": "http://localhost:8088",
        }
    if admin_password is not None:
        print("Warning: --admin is only used with --prod; ignoring.")
    return {
        "REDIS_HOST": "127.0.0.1",
        "REDIS_PORT": "6379",
        "REDIS_DB": "0",
        "DATABASE_URL": "postgresql+psycopg://postgres:password@127.0.0.1:5432/postgres",
        "SECRET_KEY": generate_random_code(256),
        "JWT_ALGORITHM": "HS256",
        "ACCESS_TOKEN_EXPIRE_MINUTES": "30",
        "REFRESH_TOKEN_EXPIRE_DAYS": "7",
        "PRINTER_MAINTENANCE_BATCH_SIZE": "100",
    }


def main():
    parser = argparse.ArgumentParser(
        description="Create a .env file with variables",
        epilog="Example: create_env.py --prod --admin <SENHA> -v CORS_ORIGINS=http://192.168.0.10:8088",
    )

    parser.add_argument(
        "--prod",
        action="store_true",
        help="Generate production .env for root compose.yaml",
    )

    parser.add_argument(
        "--admin",
        type=str,
        default=None,
        metavar="PASSWORD",
        help="Initial ADMIN_INITIAL_PASSWORD (used with --prod)",
    )

    parser.add_argument(
        "-v",
        "--variable",
        action="append",
        help="Variable to add to the .env file",
        metavar="KEY=VALUE",
    )

    parser.add_argument(
        "-p",
        "--path",
        type=str,
        default=".env",
        help="Path to the output .env file",
    )

    parser.add_argument(
        "-l",
        "--list",
        action="store_true",
        help=("list all variables"),
    )

    parser.add_argument(
        "-ld",
        "--list_default",
        action="store_true",
        help=("list all variables with default value"),
    )

    parser.add_argument(
        "-n",
        "--no_interative",
        action="store_true",
        help=("No interative mode"),
    )

    args = parser.parse_args()
    variables_default = build_default_variables(args.prod, args.admin)

    if args.list:
        print("\n")
        for item in variables_default:
            print(item)
        print("\n")

    elif args.list_default:
        print("\n")
        for item, value in variables_default.items():
            print(f"{item} = {value}")
        print("\n")

    elif args.variable:
        for var in args.variable:
            try:
                key, value = var.split("=", 1)
                if key in variables_default:
                    variables_default[key] = value
                else:
                    print(f"Warning: ignoring unknown variable '{key}'.")
            except ValueError:
                print(f"Warning: ignoring invalid variable format '{var}'. Format should be KEY=VALUE.")

        create_env(variables_default, args.path)

    elif args.no_interative or (args.prod and args.admin is not None):
        create_env(variables_default, args.path)

    else:
        question = input("The variable values have not been defined, use default values? (y/N) :")
        if question.lower() != "y":
            print("Exiting...")
            return
        create_env(variables_default, args.path)


if __name__ == "__main__":
    main()
