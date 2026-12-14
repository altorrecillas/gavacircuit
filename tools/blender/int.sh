#!/bin/bash
# cockpit iteration: ./int.sh urbano "driver,dash,door,back" [extra preview_interior args]   (sheet in cache/it/int_<id>.jpg)
cd "$(dirname "$0")"
B=/media/alejandro/WDBLACK4T/GavaNite/tools/blender-5.3.0/blender
id=$1; views=${2:-driver,dash,door,back}; shift 2
nice $B -b --factory-startup -P preview_interior.py -- --only $id --views $views --res ${RES:-960x540} --samples ${SAMPLES:-32} --sheet ${SHEET:-int_$id} "$@" 2>&1 | grep -E "Error|error|Traceback|File \"|line |Exception|built|tris|sheet" | grep -v glTF | cut -c1-300
