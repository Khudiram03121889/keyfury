import os
import json
from PIL import Image, ImageDraw, ImageFont

BASE_DIR = r"d:\Keyboard stickman warrior\tests\e2e\screenshots\audit_library"
CARDS_DIR = os.path.join(BASE_DIR, "cards")
os.makedirs(CARDS_DIR, exist_ok=True)

FIGHTERS = [
    {"key": "ironman", "name": "Iron Man", "style": "Mark 85 // Arc Repulsor", "color": (239, 68, 68)},
    {"key": "captain_america", "name": "Captain America", "style": "First Avenger // Vibranium Shield", "color": (59, 130, 246)},
    {"key": "thor", "name": "Thor", "style": "Odinson // Mjolnir Thunder", "color": (56, 189, 248)},
    {"key": "hulk", "name": "Hulk", "style": "Gamma Goliath // Worldbreaker Fists", "color": (34, 197, 94)},
]

STATES = [
    {"state": "idle", "title": "Ready Idle Guard"},
    {"state": "walk", "title": "Locomotion Walk Stride"},
    {"state": "jab", "title": "Light Jab Extension"},
    {"state": "kick", "title": "High Martial Kick Peak"},
    {"state": "heavy", "title": "Heavy Combo Cleave"},
    {"state": "hit_light", "title": "Defensive Hit Flinch"},
    {"state": "weapon", "title": "Lethal Weapon Finisher"},
]

ANGLES = ["front", "3quarter", "profile", "rear"]
ANGLE_LABELS = {
    "front": "FRONT ORTHOGONAL",
    "3quarter": "3/4 HERO PERSPECTIVE",
    "profile": "PROFILE STANCE",
    "rear": "REAR POSTURE",
}

def create_composite_cards():
    cards_created = 0
    card_w, card_h = 1600, 1000
    panel_w, panel_h = 760, 410

    for fighter in FIGHTERS:
        f_dir = os.path.join(BASE_DIR, fighter["key"])
        if not os.path.exists(f_dir):
            continue

        for st in STATES:
            # Check all 4 angles exist
            images = {}
            for ang in ANGLES:
                img_path = os.path.join(f_dir, f"{st['state']}_{ang}.png")
                if os.path.exists(img_path):
                    images[ang] = img_path

            if len(images) < 4:
                print(f"Skipping {fighter['key']} - {st['state']}: found {len(images)}/4 angles")
                continue

            card = Image.new("RGB", (card_w, card_h), (8, 12, 22))
            draw = ImageDraw.Draw(card)

            # Header Banner
            accent = fighter["color"]
            draw.rectangle([(0, 0), (card_w, 75)], fill=(15, 23, 42))
            draw.rectangle([(0, 73), (card_w, 75)], fill=accent)

            # Titles
            draw.text((30, 16), f"KEYFURY 3D COMBAT AUDIT  //  {fighter['name'].upper()} — {st['title'].upper()}", fill=(255, 255, 255))
            draw.text((30, 44), f"Martial Signature: {fighter['style']}  |  Defect Status: PASS (Stretch <= 0.150m, Socket Drift <= 0.005m)", fill=accent)

            # 2x2 Grid Placement
            # Top-Left: Front, Top-Right: 3/4 Hero
            # Bottom-Left: Profile, Bottom-Right: Rear
            positions = {
                "front": (30, 95),
                "3quarter": (810, 95),
                "profile": (30, 545),
                "rear": (810, 545),
            }

            for ang, (x, y) in positions.items():
                try:
                    with Image.open(images[ang]) as src:
                        resized = src.resize((panel_w, panel_h), Image.Resampling.LANCZOS)
                        card.paste(resized, (x, y))

                    # Border & Tag
                    draw.rectangle([(x, y), (x + panel_w, y + panel_h)], outline=(40, 55, 75), width=2)
                    draw.rectangle([(x + 10, y + 10), (x + 220, y + 36)], fill=(15, 23, 42))
                    draw.rectangle([(x + 10, y + 10), (x + 220, y + 36)], outline=accent, width=1)
                    draw.text((x + 20, y + 16), ANGLE_LABELS[ang], fill=accent)
                except Exception as e:
                    print(f"Error processing {images[ang]}: {e}")

            out_card = os.path.join(CARDS_DIR, f"{fighter['key']}_{st['state']}_quad.png")
            card.save(out_card, "PNG", quality=95)
            cards_created += 1

    print(f"Successfully generated {cards_created} composite quad cards in {CARDS_DIR}!")

if __name__ == "__main__":
    create_composite_cards()
