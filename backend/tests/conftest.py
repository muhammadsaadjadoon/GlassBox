"""Tests use their own empty storage folder, never the real one."""

import os
import tempfile

os.environ["GLASSBOX_STORAGE"] = tempfile.mkdtemp(prefix="glassbox-test-")
