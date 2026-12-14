#!/bin/bash
# helper for iterating: build one car into cache/wip.glb and render a contact sheet
#   ./run.sh marina "rear34,front34,side,top" [mode] [extra preview args]
cd "$(dirname "$0")"
B=/media/alejandro/WDBLACK4T/GavaNite/tools/blender-5.3.0/blender
id=$1; views=${2:-rear34,front34,side,top}; mode=${3:-studio}; shift 3
nice $B -b --factory-startup -P build_racecars.py -- --only $id --lods ${LODS:-0} --out cache/wip_$id.glb 2>&1 | grep -E "tris|Error|error|Traceback|File|line|clear|!|extras|limit|warn" | grep -v "glTF\|Draco\|MeshOpt"
[ "${NORENDER:-0}" = 1 ] && exit 0
nice $B -b --factory-startup -P preview_racecars.py -- --glb cache/wip_$id.glb --only $id --mode $mode --views $views --res ${RES:-800x450} --samples ${SAMPLES:-40} --out cache/it --sheet ${SHEET:-s} "$@" 2>&1 | grep -E "sheet|Error|Traceback|File|line " | grep -v "HIP"
