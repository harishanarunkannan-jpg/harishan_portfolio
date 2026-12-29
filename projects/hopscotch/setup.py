import sys

from pybind11.setup_helpers import Pybind11Extension, build_ext
from setuptools import setup

flags = [] if sys.platform == "win32" else ["-O3", "-Wall", "-Wextra"]
setup(
    ext_modules=[
        Pybind11Extension(
            "hopscotch._index",
            ["cpp/bindings.cpp"],
            depends=["cpp/hnsw.hpp"],
            cxx_std=17,
            extra_compile_args=flags,
        )
    ],
    cmdclass={"build_ext": build_ext},
)
