import json
import sqlite3
import base64
import os
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
from huggingface_hub import hf_hub_download

REPO_ID = "sentence-transformers/all-MiniLM-L6-v2"

print("1. Downloading/loading all-MiniLM-L6-v2 ONNX model & tokenizer...")
model_path = hf_hub_download(repo_id=REPO_ID, filename="onnx/model.onnx")
tokenizer_path = hf_hub_download(repo_id=REPO_ID, filename="tokenizer.json")

tokenizer = Tokenizer.from_file(tokenizer_path)
tokenizer.enable_truncation(max_length=256)
tokenizer.enable_padding(pad_id=0, pad_token="[PAD]", length=256)

session = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])

def embed_texts(texts, batch_size=32):
    all_vecs = []
    for i in range(0, len(texts), batch_size):
        batch = texts[i : i + batch_size]
        encodings = tokenizer.encode_batch(batch)
        input_ids = np.array([e.ids for e in encodings], dtype=np.int64)
        attention_mask = np.array([e.attention_mask for e in encodings], dtype=np.int64)
        token_type_ids = np.zeros_like(input_ids, dtype=np.int64)

        outputs = session.run(
            None,
            {
                "input_ids": input_ids,
                "attention_mask": attention_mask,
                "token_type_ids": token_type_ids,
            },
        )
        # Mean pooling with attention mask
        token_embeddings = outputs[0]  # (B, L, 384)
        mask_expanded = np.expand_dims(attention_mask, axis=-1).astype(np.float32)
        sum_embeddings = np.sum(token_embeddings * mask_expanded, axis=1)
        sum_mask = np.clip(mask_expanded.sum(axis=1), a_min=1e-9, a_max=None)
        pooled = sum_embeddings / sum_mask

        # L2 normalize
        norms = np.linalg.norm(pooled, axis=1, keepdims=True)
        normalized = pooled / np.clip(norms, a_min=1e-9, a_max=None)
        all_vecs.append(normalized.astype(np.float32))
    return np.vstack(all_vecs)

print("2. Loading textbook chunks from mobile_app/assets/chunks.json...")
with open("mobile_app/assets/chunks.json", "r", encoding="utf-8") as f:
    chunks = json.load(f)

print(f"   Loaded {len(chunks)} chunks. Generating 384-dim embeddings...")
texts_to_embed = [
    f"{ch.get('unit_title', '')} (Page {ch.get('page', '')}): {ch['text']}"
    for ch in chunks
]
vectors = embed_texts(texts_to_embed, batch_size=32)
print(f"   Generated embeddings shape: {vectors.shape}")

# 3. Push chunks + float32 vectors into compact SQLite DB
db_path = "book_rag.db"
if os.path.exists(db_path):
    os.remove(db_path)

conn = sqlite3.connect(db_path)
cur = conn.cursor()
cur.execute("""
    CREATE TABLE chunks (
        id TEXT PRIMARY KEY,
        unit INTEGER,
        unit_title TEXT,
        topic TEXT,
        lesson_type TEXT,
        page INTEGER,
        text TEXT,
        embedding_dim INTEGER,
        embedding BLOB
    )
""")
cur.execute("CREATE INDEX idx_chunks_page ON chunks(page)")
cur.execute("CREATE INDEX idx_chunks_topic ON chunks(topic)")

for ch, vec in zip(chunks, vectors):
    cur.execute(
        "INSERT INTO chunks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            ch["id"],
            ch.get("unit", 0),
            ch.get("unit_title", ""),
            ch.get("topic", ""),
            ch.get("lesson_type", ""),
            ch.get("page", 0),
            ch["text"],
            int(vec.shape[0]),
            vec.tobytes(),
        ),
    )

conn.commit()
db_size_mb = os.path.getsize(db_path) / (1024 * 1024)
print(f"3. Saved compact SQLite Vector DB: {db_path} ({db_size_mb:.2f} MB)")

# 4. Export compact mobile vector store JSON from SQLite for zero-native-link RN runtime
cur.execute("SELECT id, unit, unit_title, topic, page, text, embedding FROM chunks")
mobile_records = []
for row in cur.fetchall():
    cid, unit, unit_title, topic, page, text, blob = row
    b64_vec = base64.b64encode(blob).decode("ascii")
    mobile_records.append({
        "id": cid,
        "unit": unit,
        "unit_title": unit_title,
        "topic": topic,
        "page": page,
        "text": text,
        "v": b64_vec,
    })

conn.close()

vector_store = {
    "model": "all-MiniLM-L6-v2",
    "dim": 384,
    "count": len(mobile_records),
    "records": mobile_records,
}

out_json = "mobile_app/assets/vector_store.json"
with open(out_json, "w", encoding="utf-8") as f:
    json.dump(vector_store, f, ensure_ascii=False)

json_size_mb = os.path.getsize(out_json) / (1024 * 1024)
print(f"4. Exported mobile vector store: {out_json} ({json_size_mb:.2f} MB)")
