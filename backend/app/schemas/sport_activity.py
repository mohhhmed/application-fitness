from beanie import PydanticObjectId
from pydantic import BaseModel, ConfigDict, Field


class SportActivityCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class SportActivityUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class SportActivityRead(BaseModel):
    id: PydanticObjectId
    name: str
    user_id: PydanticObjectId | None
    is_archived: bool

    model_config = ConfigDict(from_attributes=True)
