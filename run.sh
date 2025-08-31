#!/bin/bash

# Medium Clone gRPC Server - Main Run Script

set -e

# Change to script directory
cd "$(dirname "$0")"

# Run the setup and start script
exec ./scripts/run.sh
