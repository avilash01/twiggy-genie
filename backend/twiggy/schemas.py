from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, EmailStr, model_validator

AllergenName = Literal["peanut","tree_nut","dairy","gluten","soy","egg","shellfish"]
Diet = Literal["veg","jain","eggetarian","nonveg"]
class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")
class Credentials(Strict):
    email: EmailStr
    password: str = Field(min_length=1,max_length=72, repr=False)
class ProfileInput(Strict):
    city: str
    diet: Diet
    allergens: list[AllergenName] = Field(default_factory=list,max_length=7)
    budget: float = Field(gt=0,le=100000)
    address: str = Field(default="",max_length=500)
    lat: float | None = Field(default=None,ge=-90,le=90)
    lng: float | None = Field(default=None,ge=-180,le=180)
    @model_validator(mode="after")
    def pair(self):
        if (self.lat is None) != (self.lng is None): raise ValueError("Provide both coordinates")
        return self
class CartUpdate(Strict):
    id: str
    quantity: int = Field(ge=0,le=20)
class Action(Strict):
    name: str
    args: dict = Field(default_factory=dict)
class Chat(Strict):
    text: str = Field(min_length=1,max_length=2000)
class Confirmation(Strict):
    confirmation_id: str
    confirmed: Literal[True]
    extra_confirmation: bool = False
