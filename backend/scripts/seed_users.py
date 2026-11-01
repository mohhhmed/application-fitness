"""Seed : insère des utilisateurs de test (1 admin + 3 sportifs) dans MongoDB.

Usage : docker compose exec backend python -m scripts.seed_users
Idempotent : les comptes existants (même email) sont ignorés.
"""

import asyncio

from app.core.security import hash_password
from app.db import init_db
from app.models.user import Role, User

USERS = [
    {"email": "admin@fitness.dev", "password": "admin12345", "role": Role.ADMIN},
    {"email": "sportif1@fitness.dev", "password": "sportif123", "role": Role.SPORTIF},
    {"email": "sportif2@fitness.dev", "password": "sportif123", "role": Role.SPORTIF},
    {"email": "sportif3@fitness.dev", "password": "sportif123", "role": Role.SPORTIF},
]


async def main() -> None:
    await init_db()
    for data in USERS:
        if await User.find_one(User.email == data["email"]):
            print(f"SKIP  {data['email']} (existe déjà)")
            continue
        await User(
            email=data["email"],
            hashed_password=hash_password(data["password"]),
            role=data["role"],
        ).insert()
        print(f"OK    {data['email']} ({data['role']})")


if __name__ == "__main__":
    asyncio.run(main())
