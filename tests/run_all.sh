#!/bin/sh
# Draait alle tests tegelijk en toont per test OK of FOUT. Uitvoer staat in shots/logs/.
cd "$(dirname "$0")/.." || exit 1
PY=${PYTHON:-python3}; L=shots/logs; mkdir -p $L; rm -f $L/*.fail
for t in test_app.py tests/*.py; do
  [ "$t" = tests/common.py ] && continue
  n=$(basename $t .py); ( $PY $t > $L/$n.log 2>&1 && echo "OK   $n" || { touch $L/$n.fail; echo "FOUT $n (zie $L/$n.log)"; } ) &
done; wait
ls $L/*.fail >/dev/null 2>&1 && exit 1; exit 0
