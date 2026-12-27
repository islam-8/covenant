import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { env } from '../config/env';
import { logger } from '../config/logger';
import type { ClauseType, Contract, ContractClause } from '../domain/entities';

export interface ClassifiedClause {
  clauseType: ClauseType;
  text: string;
  confidence: number;
}

// ── Backend 1: rule-based, zero dependencies, always available ────────────
const CLAUSE_PATTERNS: Partial<Record<ClauseType, RegExp[]>> = {
  AUTO_RENEWAL: [/automatically renew/i, /auto-renew/i, /shall renew for (a |an )?(successive|additional)/i],
  NOTICE_PERIOD: [/written notice[\s\S]{0,60}(day|month)s?\s*(prior|before|in advance)/i, /notice period of/i],
  PRICE_ESCALATION: [/increase[\s\S]{0,40}(fee|price|rate)s?/i, /annual (price|fee) increase/i, /\bCPI\b/i, /adjusted (annually|each year)/i],
  TERMINATION: [/terminate this agreement/i, /right to terminate/i, /termination for convenience/i, /early termination/i],
  LIABILITY: [/limitation of liability/i, /indemnif(y|ication)/i, /shall not be liable/i],
  CONFIDENTIALITY: [/confidential information/i, /non-disclosure/i, /shall keep confidential/i],
};

function segmentIntoParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n|(?=\n\s*(?:\d+\.|\([a-z]\)|[A-Z][a-z]+\s+\d+\.))/g)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 40 && p.length <= 4000);
}

function classifyParagraphRuleBased(paragraph: string): ClassifiedClause {
  let best: { type: ClauseType; hits: number } = { type: 'OTHER', hits: 0 };
  for (const [type, patterns] of Object.entries(CLAUSE_PATTERNS) as [ClauseType, RegExp[]][]) {
    const hits = patterns.filter((re) => re.test(paragraph)).length;
    if (hits > best.hits) best = { type, hits };
  }
  const confidence = best.hits === 0 ? 0.15 : Math.min(0.55 + best.hits * 0.15, 0.9);
  return { clauseType: best.type, text: paragraph.slice(0, 800), confidence };
}

function classifyRuleBased(documentText: string): ClassifiedClause[] {
  return segmentIntoParagraphs(documentText).map(classifyParagraphRuleBased);
}

// ── Backend 2: Anthropic-backed structured extraction (optional) ─────────
const anthropicResultSchema = z.array(
  z.object({
    clauseType: z.enum(['AUTO_RENEWAL', 'NOTICE_PERIOD', 'PRICE_ESCALATION', 'TERMINATION', 'LIABILITY', 'CONFIDENTIALITY', 'OTHER']),
    text: z.string().max(1000),
    confidence: z.number().min(0).max(1),
  }),
);

const CLASSIFIER_SYSTEM_PROMPT = `You are a contract analysis engine. Given raw text extracted from a legal
contract, identify each distinct clause relevant to renewal, termination,
notice, pricing, liability, and confidentiality. Respond with ONLY a JSON
array (no markdown fences, no prose) where each element has:
"clauseType" (one of AUTO_RENEWAL, NOTICE_PERIOD, PRICE_ESCALATION,
TERMINATION, LIABILITY, CONFIDENTIALITY, OTHER), "text" (the verbatim
clause, max 800 characters), "confidence" (0 to 1). Only include clauses
you are reasonably confident about. If none are found, respond with [].`;

function getAnthropicClient(): Anthropic {
  if (!env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is not configured');
  }
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
}

function stripCodeFences(text: string): string {
  return text.replace(/^```(json)?\s*/i, '').replace(/```\s*$/i, '').trim();
}

async function classifyWithAnthropic(documentText: string): Promise<ClassifiedClause[]> {
  const anthropic = getAnthropicClient();
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 4096,
    system: CLASSIFIER_SYSTEM_PROMPT,
    messages: [{ role: 'user', content: documentText.slice(0, 100_000) }],
  });
  const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text');
  if (!textBlock) return [];
  const parsed = JSON.parse(stripCodeFences(textBlock.text));
  return anthropicResultSchema.parse(parsed);
}

export const clauseClassifier = {
  async classify(documentText: string): Promise<ClassifiedClause[]> {
    if (env.CLASSIFIER_BACKEND === 'anthropic' && env.ANTHROPIC_API_KEY) {
      try {
        return await classifyWithAnthropic(documentText);
      } catch (err) {
        logger.warn({ err }, 'anthropic classifier failed, falling back to rule-based');
        return classifyRuleBased(documentText);
      }
    }
    return classifyRuleBased(documentText);
  },

  /** The "wow" feature: draft an actual cancellation / non-renewal notice
   * letter once a notice deadline is close. Requires ANTHROPIC_API_KEY —
   * callers should only invoke this when it's configured. */
  async draftCancellationNotice(contract: Contract, clauses: ContractClause[]): Promise<string> {
    const anthropic = getAnthropicClient();
    const relevantClauses = clauses
      .filter((c) => ['AUTO_RENEWAL', 'NOTICE_PERIOD', 'TERMINATION'].includes(c.clauseType))
      .map((c) => `[${c.clauseType}] ${c.clauseText}`)
      .join('\n\n');

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-5',
      max_tokens: 1024,
      system: `You are a commercial contracts assistant drafting a formal notice letter.
Given the contract details and any relevant clauses, draft a professional,
concise non-renewal / cancellation notice letter the customer can send to
the counterparty. Keep it factual and unambiguous about the effective date
and the fact that notice is being given. Respond with ONLY the letter
text, no markdown, no commentary.`,
      messages: [
        {
          role: 'user',
          content: `Contract: ${contract.title}\nCounterparty: ${contract.counterpartyName}\nTerm end date: ${contract.termEndDate ?? 'unknown'}\nNotice period (days): ${contract.noticePeriodDays ?? 'unknown'}\n\nRelevant clauses:\n${relevantClauses || 'none extracted'}`,
        },
      ],
    });
    const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text');
    return textBlock?.text.trim() ?? '';
  },
};
