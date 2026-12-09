#!/bin/zsh
cd "${0:A:h}"
python3 scripts/preview.py
if [[ $? -ne 0 ]]; then
  printf '\nAvvio non riuscito. Premi Invio per chiudere.\n'
  read
fi
