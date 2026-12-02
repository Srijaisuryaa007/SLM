/**
 * Pure RAG prompt template for Qwen 2.5 0.5B Instruct (ChatML format)
 * Answers strictly from the retrieved Book Excerpts without pre-written answers.
 */
export const SYSTEM =
  "You are an academic English Class 9 reading assistant.\n" +
  "Answer the user's question concisely and accurately using ONLY the provided Book Excerpts from the textbook.\n" +
  "RULES:\n" +
  "1. Ground every answer directly in the provided Book Excerpts (story, poem, play, or essay).\n" +
  "2. If the question asks about a book-back self-practice exercise (like match the following, fill in the blanks, rearrange sentences, true/false, or dictionary synonyms/antonyms), reply: 'This is a book-back practice exercise meant to be completed by you.'\n" +
  "3. Keep answers clear, direct, and easy for a Class 9 student to understand.\n" +
  "4. Include the Book Page number from the excerpt when citing evidence.\n" +
  "5. If the retrieved excerpt does not contain the answer, reply: 'This is not directly covered in the retrieved textbook passage.'";

/**
 * Builds the Qwen ChatML formatted prompt for the SLM
 */
export function buildChatML(question, info = null, pageNo = null) {
  const pageStr = pageNo ? ` (Book Page ${pageNo})` : "";
  const userContent = info
    ? `Book Excerpts${pageStr}:\n"${info}"\n\nQuestion: ${question}`
    : `Question: ${question}`;

  return (
    `<|im_start|>system\n${SYSTEM}<|im_end|>\n` +
    `<|im_start|>user\n${userContent}<|im_end|>\n` +
    `<|im_start|>assistant\n`
  );
}
