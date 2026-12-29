"""Command line: python -m hopscotch build | serve | search "your words"."""

import argparse
import os
from pathlib import Path

from . import data


def main() -> None:
    parser = argparse.ArgumentParser(prog="hopscotch", description="Semantic news search")
    parser.add_argument("--data", type=Path, default=Path(os.environ.get("HOPSCOTCH_DATA", "data")),
                        help="folder for the articles, model and index")
    commands = parser.add_subparsers(dest="command", required=True)
    build = commands.add_parser("build", help="download the articles, train the model, build the index")
    build.add_argument("--epochs", type=int, default=4)
    build.add_argument("--keep-model", action="store_true", help="reuse the trained model")
    serve = commands.add_parser("serve", help="start the web app")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8000)
    find = commands.add_parser("search", help="search from the terminal")
    find.add_argument("query")
    find.add_argument("--mode", choices=["hybrid", "semantic", "keyword"], default="hybrid")
    find.add_argument("--category", choices=data.CATEGORIES)
    find.add_argument("-k", type=int, default=5)
    args = parser.parse_args()

    from .engine import Engine

    if args.command == "build":
        from .model import TextEncoder
        from .train import train

        data.download(args.data / "raw")
        articles = data.load(args.data / "raw")
        print(f"{len(articles):,} articles")
        saved = args.data / "model.npz"
        if args.keep_model and saved.exists():
            model = TextEncoder.load(saved)
        else:
            model = train(articles, epochs=args.epochs)
        Engine.build(articles, model, log=print).save(args.data)
        print(f"Saved to {args.data}. Next: python -m hopscotch serve")
    elif args.command == "serve":
        import uvicorn

        os.environ["HOPSCOTCH_DATA"] = str(args.data)
        uvicorn.run("hopscotch.api:app", host=args.host, port=args.port)
    else:
        found = Engine.load(args.data).search(args.query, args.mode, args.category, args.k)
        for n, r in enumerate(found["results"], 1):
            print(f"{n}. {r['title']}  [{r['category']}]\n   {r['text'][:160]}")
        print(f"\n{found['ms'].get('total', 0)} ms")


if __name__ == "__main__":
    main()
