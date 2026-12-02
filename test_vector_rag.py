import sqlite3
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
from huggingface_hub import hf_hub_download

REPO_ID = "sentence-transformers/all-MiniLM-L6-v2"
model_path = hf_hub_download(repo_id=REPO_ID, filename="onnx/model.onnx", local_files_only=True)
tokenizer_path = hf_hub_download(repo_id=REPO_ID, filename="tokenizer.json", local_files_only=True)

tokenizer = Tokenizer.from_file(tokenizer_path)
tokenizer.enable_truncation(max_length=256)
tokenizer.enable_padding(pad_id=0, pad_token="[PAD]", length=256)
session = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])

def embed_query(text):
    enc = tokenizer.encode(text)
    input_ids = np.array([enc.ids], dtype=np.int64)
    attention_mask = np.array([enc.attention_mask], dtype=np.int64)
    token_type_ids = np.zeros_like(input_ids, dtype=np.int64)
    outputs = session.run(None, {
        "input_ids": input_ids,
        "attention_mask": attention_mask,
        "token_type_ids": token_type_ids,
    })
    mask_exp = np.expand_dims(attention_mask, axis=-1).astype(np.float32)
    pooled = np.sum(outputs[0] * mask_exp, axis=1) / np.clip(mask_exp.sum(axis=1), 1e-9, None)
    norm = np.linalg.norm(pooled, axis=1, keepdims=True)
    return (pooled / np.clip(norm, 1e-9, None))[0].astype(np.float32)

conn = sqlite3.connect("book_rag.db")
cur = conn.cursor()
cur.execute("SELECT id, unit_title, page, text, embedding FROM chunks")
rows = cur.fetchall()
conn.close()

matrix = np.vstack([np.frombuffer(r[4], dtype=np.float32) for r in rows])

queries = [
    "Why did Aunt Polly cry when she saw Tom and the cat?",
    "How did Brij's sister survive under the collapsed house?",
    "Why was Margie surprised when Tommy showed her a printed book?",
    "How does C.V. Raman explain preventing soil from washing away?",
    "Why did the narrator eat all the oranges inside Pongo's cabin?"
]

for q in queries:
    qv = embed_query(q)
    scores = matrix @ qv
    top_idx = np.argsort(-scores)[:2]
    print(f"\nQ: {q}")
    for idx in top_idx:
        cid, unit, page, text, _ = rows[idx]
        print(f"  -> [{scores[idx]:.3f}] Page {page} ({unit}): {text[:130]}...")
