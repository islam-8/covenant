"""
Two interchangeable embedding backends behind one interface, selected by
EMBEDDING_BACKEND (see server.py).

- HashingEmbedder: dependency-free, deterministic, offline, zero
  cold-start. A real technique -- the "hashing trick" / feature hashing
  (Weinberger et al., 2009) -- not a placeholder. It captures lexical
  overlap well, which is enough to cluster near-duplicate clause
  language; it does not capture deep semantics.
- TransformerEmbedder: production-grade semantic embeddings via
  sentence-transformers. Requires network egress to download model
  weights on first run, plus requirements-transformer.txt installed.
"""

import hashlib
import math
import re
from typing import List, Protocol

_TOKEN_RE = re.compile(r"[a-zA-Z0-9]+")


class Embedder(Protocol):
    dimensions: int
    model_version: str

    def embed(self, text: str) -> List[float]: ...
    def embed_batch(self, texts: List[str]) -> List[List[float]]: ...


class HashingEmbedder:
    model_version = "hashing-v1"

    def __init__(self, dimensions: int = 384, seed: int = 1337):
        self.dimensions = dimensions
        self._seed = seed

    def _tokenize(self, text: str) -> List[str]:
        tokens = _TOKEN_RE.findall(text.lower())
        bigrams = [f"{a}_{b}" for a, b in zip(tokens, tokens[1:])]
        return tokens + bigrams

    def _hash_token(self, token: str) -> int:
        digest = hashlib.sha256(f"{self._seed}:{token}".encode("utf-8")).hexdigest()
        return int(digest, 16)

    def embed(self, text: str) -> List[float]:
        vector = [0.0] * self.dimensions
        tokens = self._tokenize(text)
        if not tokens:
            return vector
        for token in tokens:
            h = self._hash_token(token)
            index = h % self.dimensions
            sign = 1.0 if (h // self.dimensions) % 2 == 0 else -1.0
            vector[index] += sign
        norm = math.sqrt(sum(v * v for v in vector))
        if norm > 0:
            vector = [v / norm for v in vector]
        return vector

    def embed_batch(self, texts: List[str]) -> List[List[float]]:
        return [self.embed(t) for t in texts]


class TransformerEmbedder:
    """Requires: pip install -r requirements-transformer.txt
    Downloads model weights on first run -- needs network egress at deploy
    time, or an image pre-baked with the weights cached."""

    def __init__(self, model_name: str = "sentence-transformers/all-MiniLM-L6-v2"):
        from sentence_transformers import SentenceTransformer  # optional dependency, imported lazily

        self._model = SentenceTransformer(model_name)
        self.dimensions = self._model.get_sentence_embedding_dimension()
        self.model_version = model_name

    def embed(self, text: str) -> List[float]:
        return self._model.encode(text, normalize_embeddings=True).tolist()

    def embed_batch(self, texts: List[str]) -> List[List[float]]:
        vectors = self._model.encode(texts, normalize_embeddings=True, batch_size=32)
        return [v.tolist() for v in vectors]


def build_embedder(backend: str, dimensions: int, transformer_model_name: str) -> Embedder:
    if backend == "transformer":
        return TransformerEmbedder(transformer_model_name)
    return HashingEmbedder(dimensions=dimensions)
