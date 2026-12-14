"""Read an owner-only JSON configuration file."""

import json
import os
from pathlib import Path
import stat


def read_private_json(path: Path):
    if not path.is_absolute() or path.is_symlink():
        raise ValueError('private_configuration_path_required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077 or info.st_uid != os.getuid():
            raise ValueError('private_configuration_permissions')
        with os.fdopen(fd, closefd=False) as stream:
            return json.load(stream)
    finally:
        os.close(fd)
