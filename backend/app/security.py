"""Mots de passe : on ne stocke jamais le mot de passe, seulement son empreinte (hash).

À réutiliser par la partie authentification :
    user.password_hash = hash_password("MonMotDePasse1")
    verify_password("MonMotDePasse1", user.password_hash)  # True / False
"""

from pwdlib import PasswordHash

_password_hash = PasswordHash.recommended()  # algorithme Argon2


def hash_password(password: str) -> str:
    return _password_hash.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return _password_hash.verify(password, password_hash)
