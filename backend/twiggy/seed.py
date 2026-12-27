import json
from sqlalchemy import select
from .config import ROOT
from .models import Restaurant, MenuItem, Allergen, DietaryTag

ALLERGENS = {"peanut","tree_nut","dairy","gluten","soy","egg","shellfish"}
def seed(db):
    data = ROOT / "data" / "twiggy_genie_v1"
    restaurants = json.loads((data / "restaurants.json").read_text(encoding="utf-8"))
    dishes = json.loads((data / "dishes.json").read_text(encoding="utf-8"))
    allergens = {a: db.get(Allergen, a) or Allergen(id=a) for a in ALLERGENS}
    tags = {t: db.get(DietaryTag, t) or DietaryTag(id=t) for t in ["veg","egg","nonveg","jain"]}
    db.add_all(list(allergens.values()) + list(tags.values()))
    db.flush()
    restaurant_ids=set(db.scalars(select(Restaurant.id)))
    for row in restaurants:
        if row["id"] not in restaurant_ids: db.add(Restaurant(**row))
    db.flush()
    item_ids=set(db.scalars(select(MenuItem.id)))
    for row in dishes:
        if row["id"] in item_ids: continue
        values = dict(row)
        labels = values.pop("allergens", None)
        item = MenuItem(**values, allergen_known=isinstance(labels,list) and all(a in allergens for a in labels))
        item.allergens = [allergens[a] for a in (labels or []) if a in allergens]
        item.tags = [tags[row["veg_type"]]] + ([tags["jain"]] if row["jain_friendly"] else [])
        db.add(item)
        # The supplied dataset has no ingredient lists. Do not invent them.
    db.commit()

if __name__ == "__main__":
    from .db import session_factory
    with session_factory()() as db: seed(db)
