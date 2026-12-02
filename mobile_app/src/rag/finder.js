// Pure RAG Textbook Retriever & Interactive Page Explorer for English Class 9 Textbook
// Note: Zero pre-written answers are injected. Book-back practice exercises are left for the student.
import chunks from '../../assets/chunks.json';
import pageIndex from '../../assets/page_index.json';

const STOP = new Set(
  "a an the is are was were of for to in on at and or do does did i my me you your what whats how can could when who whom which where there it be been with about tell please much many have has had will would if any get this that these those from by"
    .split(" ")
);

function getWords(text) {
  if (!text) return [];
  const matches = (text.toLowerCase().match(/[a-z0-9]+/g) || []);
  return matches.filter((w) => !STOP.has(w) && w.length > 2);
}

/**
 * Detects book-back practice exercises meant to be completed by the student themselves.
 */
export function checkBookBackSelfExercise(query) {
  if (!query || !query.trim()) return null;
  const q = query.toLowerCase().trim();

  const bookBackPatterns = [
    /match the following/,
    /match the words/,
    /column a and b/,
    /rearrange the following/,
    /correct sequence/,
    /fill in the blanks?/,
    /complete the summary/,
    /complete the mind map/,
    /complete the tabular column/,
    /complete the paragraph/,
    /using a dictionary/,
    /consult a dictionary/,
    /find (?:out )?the synonym/,
    /find (?:out )?the antonym/,
    /homophones/,
    /phrasal verbs/,
    /true or false/,
    /indicate (?:either )?['‘]?t['’]? or ['‘]?f['’]?/,
    /_{3,}/
  ];

  if (bookBackPatterns.some((pat) => pat.test(q))) {
    return {
      isBookBackExercise: true,
      message:
        "📝 This is a book-back practice exercise meant to be completed by you, so I cannot answer it directly.\n\nPlease ask any question about the lessons, stories, poems, or plays from the English Class 9 textbook and I will answer it from the book!",
    };
  }

  return null;
}

/**
 * Checks if the user is asking to browse/list questions by page number or unit.
 * E.g., "Page 33", "Book Page 6", "Unit 2", "Page 106"
 */
export function checkPageOrUnitRequest(query) {
  if (!query || !query.trim()) return null;
  const q = query.toLowerCase().trim();

  // 1. Page match
  const pageMatch = q.match(/(?:book\s+)?(?:page|p\.?)\s*([0-9]{1,3})/i) || q.match(/^([0-9]{1,3})$/);
  if (pageMatch) {
    const pageNo = pageMatch[1];
    if (pageIndex.pages && pageIndex.pages[pageNo]) {
      const data = pageIndex.pages[pageNo];
      return {
        isQuestionPicker: true,
        type: 'page',
        page: pageNo,
        unit: data.unit,
        title: data.title,
        questions: data.questions,
      };
    } else {
      return {
        isQuestionPicker: true,
        type: 'page',
        page: pageNo,
        unit: 'Tamil Nadu English Class 9',
        title: `Book Page ${pageNo}`,
        questions: [
          `Explain the main lesson concepts on Page ${pageNo}`,
          `Summarize the story events on Page ${pageNo}`,
        ],
      };
    }
  }

  // 2. Unit match
  const unitMatch = q.match(/unit\s*([0-9]+)/i);
  if (unitMatch) {
    const unitId = parseInt(unitMatch[1], 10);
    const unitInfo = pageIndex.units.find((u) => u.id === unitId);
    if (unitInfo) {
      const unitQuestions = [];
      unitInfo.pages.forEach((p) => {
        const pStr = p.toString();
        if (pageIndex.pages[pStr] && pageIndex.pages[pStr].questions) {
          pageIndex.pages[pStr].questions.forEach((qItem) => {
            if (!unitQuestions.includes(qItem)) {
              unitQuestions.push(qItem);
            }
          });
        }
      });

      return {
        isQuestionPicker: true,
        type: 'unit',
        unit: unitInfo.title,
        title: `Pages ${unitInfo.pages[0]} to ${unitInfo.pages[unitInfo.pages.length - 1]}`,
        questions: unitQuestions,
      };
    }
  }

  return null;
}

/**
 * Fallback keyword chunk search over textbook prose (used only if on-device vector embedder is unavailable).
 */
export function findFact(question) {
  if (!question || !question.trim()) return null;

  const pickerResult = checkPageOrUnitRequest(question);
  if (pickerResult) return pickerResult;

  const bookBackResult = checkBookBackSelfExercise(question);
  if (bookBackResult) return bookBackResult;

  const qWords = getWords(question);
  if (qWords.length === 0) return null;
  const qLower = question.toLowerCase();
  const isWhoOrAbout = /\b(who|about|author|intro|introduction|born|biography)\b/i.test(qLower);

  let bestChunk = null;
  let bestChunkScore = 0;

  for (const ch of chunks) {
    const chTextLower = (ch.text || "").toLowerCase();
    const chTextWords = getWords(chTextLower);
    const chTextWordSet = new Set(chTextWords);
    const chKwSet = new Set(ch.keywords || []);

    let score = 0;
    for (const qw of qWords) {
      if (chTextWordSet.has(qw)) {
        score += 4.0;
      } else if (qw.length >= 5 && chTextWords.some((tw) => tw.slice(0, 5) === qw.slice(0, 5))) {
        // Fuzzy prefix match for minor typos like "tendulakr" -> "tendulkar"
        score += 3.0;
      } else if (chKwSet.has(qw)) {
        score += 1.0;
      }
    }

    if (score === 0) continue;

    // Boost biography / "About the author" chunks for "who is ..." / "intro" queries
    if (isWhoOrAbout && chTextLower.includes("about the author")) {
      score += 8.0;
    }

    if (score > bestChunkScore) {
      bestChunkScore = score;
      bestChunk = ch;
    }
  }

  if (bestChunk) {
    return {
      isDirectQA: false,
      chunk: bestChunk.text,
      page: bestChunk.page,
      unit: bestChunk.unit_title,
    };
  }

  return null;
}
