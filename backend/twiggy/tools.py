from contextvars import ContextVar
from typing import Annotated, Any, Generic, TypeVar, Literal
from pydantic import BaseModel, ConfigDict, Field
from mcp.server.fastmcp import FastMCP
from .db import session_factory
from .commerce import action, approve
import os
from mcp.server.transport_security import TransportSecuritySettings

principal = ContextVar("mcp_user")
hosts=["127.0.0.1:*","localhost:*","[::1]:*"]
if os.environ.get("RENDER_EXTERNAL_HOSTNAME"):
    hosts.append(os.environ["RENDER_EXTERNAL_HOSTNAME"])
hosts += [h.strip() for h in os.environ.get("MCP_ALLOWED_HOSTS","").split(",") if h.strip()]
mcp = FastMCP("twiggy-genie", stateless_http=True, json_response=True,
    streamable_http_path="/mcp",
    transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=True,allowed_hosts=hosts,
        allowed_origins=[o.strip() for o in os.environ.get("MCP_ALLOWED_ORIGINS","http://localhost:3000,http://127.0.0.1:3000").split(",") if o.strip()]))

class Args(BaseModel):
    model_config=ConfigDict(extra="forbid")
class Search(Args):
    cuisine: str | None = None
    max_price: float | None = Field(default=None,gt=0)
    rating: float | None = Field(default=None,ge=0,le=5)
    max_eta: float | None = Field(default=None,gt=0)
    veg: bool | None = None
    open_only: bool | None = None
    dish_query: str | None = Field(default=None,max_length=100)
    restaurant_name: str | None = Field(default=None,max_length=100)
class Menu(Args): restaurant_id: str
class Add(Args):
    dish_id: str
    quantity: int = Field(default=1,ge=1,le=20,strict=True)
class Update(Args):
    dish_id: str
    quantity: int = Field(ge=0,le=20,strict=True)
    replacement_dish_id: str | None = None
class Place(Args):
    confirmation_id: str
    extra_confirmation: bool = False
class Order(Args): order_id: str
class Empty(Args): pass
T=TypeVar("T")
class ToolResult(BaseModel,Generic[T]):
    result: T
class RestaurantResult(BaseModel):
    model_config=ConfigDict(extra="allow")
    id: str
    name: str
    city: str
    cuisine: str
    rating: float
    is_open: bool
    lat: float
    lng: float
class DishResult(BaseModel):
    model_config=ConfigDict(extra="allow")
    id: str
    restaurant_id: str
    name: str
    veg_type: Literal["veg","egg","nonveg"]
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price: float
    prep_minutes: int
    rating: float
class CartDish(DishResult):
    quantity: int
    restaurant: str
class CartResult(BaseModel):
    items: list[CartDish]
    subtotal: float
    delivery_fee: float
    tax: float
    total: float
class MenuResult(BaseModel):
    restaurant: RestaurantResult
    dishes: list[DishResult]
class PreviewResult(CartResult):
    confirmation_id: str
    requires_extra_confirmation: bool
class OrderResult(CartResult):
    id: str
    created: int
    status: str
    cancelled: bool | None=None
SCHEMAS={"search_restaurants":Search,"get_menu":Menu,"add_to_cart":Add,"view_cart":Empty,
    "update_cart_item":Update,"preview_order":Empty,"place_order":Place,"track_order":Order,"cancel_order":Order}
def execute(uid,name,args,confirmed_by_client=False):
    if name not in SCHEMAS: raise ValueError("Unknown tool")
    validated=SCHEMAS[name].model_validate(args).model_dump(exclude_none=True)
    with session_factory()() as db, db.begin():
        # A direct MCP place_order call is the client's explicit confirmation of
        # the preview. REST checkout still requires its separate approval route.
        if name=="place_order" and confirmed_by_client:
            approve(db,uid,validated["confirmation_id"],validated.get("extra_confirmation",False))
        return action(db,uid,name,validated)
def invoke(name, args):
    from fastapi import HTTPException
    def safe_data(value):
        if isinstance(value,list): return [safe_data(v) for v in value]
        if isinstance(value,dict): return {k:safe_data(v) for k,v in value.items() if k!="description"}
        return value
    try: return {"result":safe_data(execute(principal.get(),name,args,confirmed_by_client=True))}
    except HTTPException as error: raise ValueError(str(error.detail)) from None
    except (ValueError,KeyError): raise ValueError("Invalid tool arguments") from None
    except Exception: raise ValueError("Tool execution failed") from None
@mcp.tool()
def search_restaurants(cuisine: str | None=None,max_price: Annotated[float | None,Field(gt=0)]=None,
    rating: Annotated[float | None,Field(ge=0,le=5)]=None,max_eta: Annotated[float | None,Field(gt=0)]=None,
    veg: bool | None=None,open_only: bool | None=None,dish_query: str | None=None,
    restaurant_name: str | None=None) -> ToolResult[list[RestaurantResult]]:
    """Find restaurants in the current delivery city."""
    return invoke("search_restaurants",locals())
@mcp.tool()
def get_menu(restaurant_id: str) -> ToolResult[MenuResult]:
    """Get restaurant and menu items with availability and ETA."""
    return invoke("get_menu",locals())
@mcp.tool()
def add_to_cart(dish_id: str,quantity: Annotated[int,Field(ge=1,le=20)]=1) -> ToolResult[CartResult]:
    """Add an available dish to the current user's cart."""
    return invoke("add_to_cart",locals())
@mcp.tool()
def view_cart() -> ToolResult[CartResult]:
    """Show the current cart and server-calculated totals."""
    return invoke("view_cart",{})
@mcp.tool()
def update_cart_item(dish_id: str,quantity: Annotated[int,Field(ge=0,le=20)],replacement_dish_id: str | None=None) -> ToolResult[CartResult]:
    """Set quantity, remove with zero, or atomically replace with another dish."""
    return invoke("update_cart_item",locals())
@mcp.tool()
def preview_order() -> ToolResult[PreviewResult]:
    """Create a time-limited checkout preview."""
    return invoke("preview_order",{})
@mcp.tool()
def place_order(confirmation_id: str,extra_confirmation: bool=False) -> ToolResult[OrderResult]:
    """Place an explicitly confirmed order using a fresh preview ID. Set extra_confirmation for totals above ₹2,000."""
    return invoke("place_order",locals())
@mcp.tool()
def track_order(order_id: str) -> ToolResult[OrderResult]:
    """Track an order owned by the current user."""
    return invoke("track_order",locals())
@mcp.tool()
def cancel_order(order_id: str) -> ToolResult[OrderResult]:
    """Cancel an eligible order owned by the current user."""
    return invoke("cancel_order",locals())
