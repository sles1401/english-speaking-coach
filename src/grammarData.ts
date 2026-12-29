export interface TenseEntry {
  id: number;
  group: "Present" | "Past" | "Future" | "Past Future";
  name: string;
  formula: string;
  whenToUse: string;
  examples: {
    positive: string;
    negative: string;
    question: string;
  };
  practiceTopic: string;
}

export const SIXTEEN_TENSES: TenseEntry[] = [
  {
    id: 1,
    group: "Present",
    name: "Simple Present",
    formula: "S + V1 (s/es)  |  S + do/does + not + V1",
    whenToUse: "Daily habits, facts, routines, and general truths.",
    examples: {
      positive: "I practice English every evening.",
      negative: "I don't understand this backend.",
      question: "Do you speak with partners on Discord?",
    },
    practiceTopic: "Daily routines using Simple Present (including 'I don't')",
  },
  {
    id: 2,
    group: "Present",
    name: "Present Continuous",
    formula: "S + am/is/are + V-ing",
    whenToUse: "Actions happening right now or temporary situations.",
    examples: {
      positive: "I am practicing my speaking skills right now.",
      negative: "I'm not feeling shy today.",
      question: "Are you working on a new project?",
    },
    practiceTopic: "What I am doing right now (Present Continuous)",
  },
  {
    id: 3,
    group: "Present",
    name: "Present Perfect",
    formula: "S + have/has + V3",
    whenToUse: "Past experiences or actions that started in the past and still connect to now.",
    examples: {
      positive: "I have learned English for twelve years.",
      negative: "I haven't tried that roleplay yet.",
      question: "Have you ever done an English job interview?",
    },
    practiceTopic: "Life experiences using Present Perfect (have/has + V3)",
  },
  {
    id: 4,
    group: "Present",
    name: "Present Perfect Continuous",
    formula: "S + have/has + been + V-ing",
    whenToUse: "Actions that started in the past and are still continuing now (focus on duration).",
    examples: {
      positive: "I have been practicing with SpeakFlow for ten minutes.",
      negative: "I haven't been sleeping well lately.",
      question: "How long have you been learning English?",
    },
    practiceTopic: "Ongoing habits and duration (Present Perfect Continuous)",
  },
  {
    id: 5,
    group: "Past",
    name: "Simple Past",
    formula: "S + V2  |  S + did + not + V1",
    whenToUse: "Completed actions at a specific time in the past.",
    examples: {
      positive: "I felt impressed when I tried the app.",
      negative: "I didn't understand what the interviewer said.",
      question: "Did you talk with your speaking partner yesterday?",
    },
    practiceTopic: "A past story or interview using Simple Past (V2 / didn't)",
  },
  {
    id: 6,
    group: "Past",
    name: "Past Continuous",
    formula: "S + was/were + V-ing",
    whenToUse: "An action that was in progress at a specific moment in the past.",
    examples: {
      positive: "I was thinking about the right word when you replied.",
      negative: "I wasn't paying attention at that moment.",
      question: "Were you practicing English last night?",
    },
    practiceTopic: "Interrupted past moments (Past Continuous)",
  },
  {
    id: 7,
    group: "Past",
    name: "Past Perfect",
    formula: "S + had + V3",
    whenToUse: "An action that happened before another past action.",
    examples: {
      positive: "I had prepared my notes before the interview started.",
      negative: "I hadn't met my speaking partner before joining Discord.",
      question: "Had you studied the topic before the call?",
    },
    practiceTopic: "Events before another past event (Past Perfect)",
  },
  {
    id: 8,
    group: "Past",
    name: "Past Perfect Continuous",
    formula: "S + had + been + V-ing",
    whenToUse: "An ongoing action that continued up to a point in the past.",
    examples: {
      positive: "I had been waiting for twenty minutes before the call began.",
      negative: "I hadn't been practicing regularly before this week.",
      question: "Had you been working long before you took a break?",
    },
    practiceTopic: "Duration before a past event (Past Perfect Continuous)",
  },
  {
    id: 9,
    group: "Future",
    name: "Simple Future",
    formula: "S + will + V1  |  S + am/is/are + going to + V1",
    whenToUse: "Future plans, promises, or instant decisions.",
    examples: {
      positive: "I will practice for ten minutes tomorrow.",
      negative: "I won't apologize for making small mistakes.",
      question: "Will you try the roleplay mode next?",
    },
    practiceTopic: "My plans for tomorrow and next week (Simple Future)",
  },
  {
    id: 10,
    group: "Future",
    name: "Future Continuous",
    formula: "S + will + be + V-ing",
    whenToUse: "An action that will be happening at a specific time in the future.",
    examples: {
      positive: "This time tomorrow, I will be speaking English confidently.",
      negative: "I won't be working late tonight.",
      question: "Will you be practicing at 8 PM?",
    },
    practiceTopic: "What I will be doing tomorrow evening (Future Continuous)",
  },
  {
    id: 11,
    group: "Future",
    name: "Future Perfect",
    formula: "S + will + have + V3",
    whenToUse: "An action that will be finished before a certain time in the future.",
    examples: {
      positive: "By next month, I will have completed thirty sessions.",
      negative: "I won't have finished the report by noon.",
      question: "Will you have learned fifty new words by Friday?",
    },
    practiceTopic: "Goals I will have achieved (Future Perfect)",
  },
  {
    id: 12,
    group: "Future",
    name: "Future Perfect Continuous",
    formula: "S + will + have + been + V-ing",
    whenToUse: "How long an action will have been continuing by a future time.",
    examples: {
      positive: "By December, I will have been speaking English daily for a year.",
      negative: "I won't have been living here long by then.",
      question: "How long will you have been studying by next year?",
    },
    practiceTopic: "Long-term milestones (Future Perfect Continuous)",
  },
  {
    id: 13,
    group: "Past Future",
    name: "Simple Past Future",
    formula: "S + would + V1",
    whenToUse: "Polite requests, hypothetical situations, or future plans viewed from the past.",
    examples: {
      positive: "I would like to practice a job interview.",
      negative: "I wouldn't say that in a formal meeting.",
      question: "Would you help me with my pronunciation?",
    },
    practiceTopic: "Polite requests and hypotheticals using 'would'",
  },
  {
    id: 14,
    group: "Past Future",
    name: "Past Future Continuous",
    formula: "S + would + be + V-ing",
    whenToUse: "An action that would be happening in a hypothetical or past-future scenario.",
    examples: {
      positive: "If I had more free time, I would be traveling right now.",
      negative: "I wouldn't be worrying if I felt prepared.",
      question: "Would you be working from home today?",
    },
    practiceTopic: "Imaginary situations using 'would be + V-ing'",
  },
  {
    id: 15,
    group: "Past Future",
    name: "Past Future Perfect",
    formula: "S + would + have + V3",
    whenToUse: "Hypothetical past outcomes that didn't happen (Third Conditional).",
    examples: {
      positive: "I would have answered faster if I hadn't felt nervous.",
      negative: "I wouldn't have known without your help.",
      question: "Would you have taken the job if they offered it?",
    },
    practiceTopic: "Hypothetical past outcomes using 'would have + V3'",
  },
  {
    id: 16,
    group: "Past Future",
    name: "Past Future Perfect Continuous",
    formula: "S + would + have + been + V-ing",
    whenToUse: "Duration of a hypothetical action up to a point in the past.",
    examples: {
      positive: "If the call hadn't dropped, we would have been talking for an hour.",
      negative: "I wouldn't have been waiting so long if I had checked the time.",
      question: "Would you have been studying all night without a break?",
    },
    practiceTopic: "Hypothetical duration using 'would have been + V-ing'",
  },
];
