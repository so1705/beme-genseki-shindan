#!/bin/zsh
# usage: gen_char.sh CODE  (reads tools/chars.tsv)
cd "$(dirname "$0")/.."
line=$(grep "^$1	" tools/chars.tsv)
IFS=$'\t' read -r code animal color props key <<< "$line"
if [[ "$key" == "magenta" ]]; then bg="#FF00FF (pure magenta)"; else bg="#00FF00 (pure chroma green)"; fi
out="raw/char_${code}.png"
[[ -s "$out" ]] && { echo "skip $code"; exit 0; }
prompt="Use your built-in image generation tool to create ONE image, then copy the generated PNG into ./${out} (look under ~/.codex/generated_images for the newest file if needed). Do nothing else.
Image spec — part of a consistent 16-character collectible series, so follow the style exactly:
A premium designer-toy blind-box collectible figure of a chibi ${animal} character. Big head, small body, about 2.5 heads tall, rounded friendly proportions. Soft matte vinyl material with subtle glossy highlights, gentle studio lighting with soft rim light, high-end 3D render quality like a real toy photo.
Signature color of this character: ${color} (use it in the outfit accents).
Outfit and props: ${props}.
A small glowing faceted crystal in the signature color hangs as a pendant on the chest.
Full body, centered, standing, 3/4 view, the whole figure fits in frame with margin, feet visible.
Background: perfectly flat solid ${bg}, no shadow on the background, no floor, no gradient, no vignette. The character itself must not contain the background color.
No text, no letters, no logo, no watermark. Square 1024x1024."
codex exec --skip-git-repo-check -s workspace-write "$prompt" > "raw/log_${code}.txt" 2>&1
ls -la "$out" 2>/dev/null || echo "FAILED $code"
