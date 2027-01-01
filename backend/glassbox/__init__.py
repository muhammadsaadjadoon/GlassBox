"""GlassBox: look inside a model, and replace it with one that people can read."""

import os

# The web server and model training share the processor. One core stays free, so pages keep loading.
os.environ.setdefault("OMP_NUM_THREADS", str(max(1, (os.cpu_count() or 2) - 1)))
os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")

__version__ = "1.0.0"
