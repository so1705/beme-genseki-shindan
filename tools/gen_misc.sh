#!/bin/zsh
cd "$(dirname "$0")/.."
name=$1; spec=$2
out="raw/${name}.png"; [[ -s "$out" ]] && exit 0
codex exec --skip-git-repo-check -s workspace-write </dev/null "Use your built-in image generation tool to create ONE image, then copy the generated PNG into ./${out} (look under ~/.codex/generated_images for the newest file if needed). Do nothing else.
Style: premium designer-toy collectible, soft matte vinyl with subtle glossy highlights, gentle studio lighting with soft rim light, high-end 3D render like a real toy photo. ${spec}
Background: perfectly flat solid #00FF00 (pure chroma green), no shadow on background, no floor, no gradient. The object must not contain that green. No text, no logo, no watermark. Square 1024x1024." > "raw/log_${name}.txt" 2>&1
ls -la "$out" || echo FAILED $name
