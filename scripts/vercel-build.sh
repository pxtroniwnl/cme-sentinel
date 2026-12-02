#!/bin/sh
set -e
mkdir -p frontend/public/data
PYTHONPATH=backend/src python3 -m sentinel catalog --out frontend/public/data \
  || curl -fsS --retry 3 https://cme-sentinel.vercel.app/data/catalog.json -o frontend/public/data/catalog.json
cp backend/data/cases.json frontend/public/data/cases.json
cd frontend
npm ci
npm run build
