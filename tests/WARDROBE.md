# Outfits: private wardrobe and flat-lay photo board (staged)

A compact Home shortcut opens Outfits. Add a named item in one of seven
categories, optionally choose a local photo, filter/search the wardrobe, and
select items to lay out together. The Suggest an outfit button makes a basic
combination using available categories (dress or top/bottom, then shoes,
jewellery, jacket and accessory if present). It is not a recommendation that
the shapes, colours, weather, or fit are necessarily compatible. Save a named
dated outfit, use it again, and archive or restore items without removing
references from existing outfit records.

This is a visual photo board, **not avatar try-on**. No fit/body rendering,
clothing recognition, image generation, AI provider or third-party photo
service is used. The browser locally resamples selected JPEG, PNG, WebP,
AVIF or supported HEIC/HEIF files and re-encodes the thumbnail as JPEG, with
no original file or EXIF metadata stored. Unsupported formats get a fallback.
No image URL downloads are accepted.

Existing Tiny note records are reused with a small wardrobe metadata field and
filed=true, preventing new records from appearing in older clients' Inbox.
Wardrobe data is included in the existing private backup/sync serializer.
This does not introduce a database or change the Worker or sync configuration.
Live cross-device sync is not verified. Thumbnails are limited to 16,000
characters each, to 512 KiB total, up to 300 items and 150 outfits, and growth
is rejected if the current local saved-data footprint would pass 2 MiB.
These conservative bounds leave room for other app records. A large existing
sync conflict set could still approach the server's existing 4 MiB request
limit; this prototype does not change server-side quotas. Removing a photo
through Edit frees thumbnail space. Archive is reversible, not deletion.

Local tests check serializer compatibility, record references, limits, image
input restrictions and suggestion logic. Browser tests use a synthetic
colour swatch, mock accounts, and prior regressions, not Kathy's photos/data.
Before a live release, inspect the test copy, verify a fresh private backup,
and verify the actual device sync and camera/file picker workflow.

## Click-to-wear fitting room
The avatar and clothing photo buttons are shown together. A tap puts a local
transparent cutout on the avatar. A second tap removes it; a different top,
bottom, dress, jacket or pair of shoes replaces the previous item in that slot.
Dresses and separate tops/bottoms are mutually exclusive. Jewellery and
accessories may be combined. Edit and archive controls are available under
Manage clothes. A selected older photo can receive a temporary background
removal in memory; if it cannot be cleanly separated, the original is kept
and Tiny asks for a clearer photograph.

The approved personal avatar is installed by its owner on each device using
Install my avatar. It must never be embedded in the public repository, preview
server, fixtures or logs. Avatar installation and clothing selection do not
alter any existing saved wardrobe records. This is a local flat image
composite, not a realistic fabric fit simulation. True generated try-on
requires a separately secured image service.

## Automatic garment fit
Tap a clothing photo to position its cutout using category-specific body
anchors and its original aspect ratio. A clean existing transparent photo
is supported, as well as a plain background. Optional Adjust fit controls
change size and position, and Reset restores the automatic placement. The
adjustments are local to the device and keyed to the installed avatar and
photo, so replacing either does not reuse an obsolete adjustment. No private
photos, body measurements, or adjustment records are sent to an AI service.
The composite is a visual outfit planner, not a physical sizing guarantee.
