from beanie import Document, PydanticObjectId


class SportActivity(Document):
    """Une activité sportive. Collection « sport_activities »."""

    name: str
    # Vide (None) = activité du catalogue, proposée à tous.
    # Rempli = activité personnelle créée par cet utilisateur.
    user_id: PydanticObjectId | None = None
    # RG8 : on ne supprime jamais une activité (cela casserait l'historique des séances),
    # on l'archive. Une activité archivée n'apparaît plus dans les listes.
    is_archived: bool = False

    class Settings:
        name = "sport_activities"
        indexes = ["user_id"]
