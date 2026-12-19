#!/bin/sh
# Rebuild models in Blender, each in its own process:  sh tools/model.sh shell ship crane
BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
for n in "$@"; do
  "$BLENDER" -b --factory-startup -P art/export.py -- "$n" 2>&1 | grep -E "triangles|Error|error|File|line|Warning: inv" &
done
wait
