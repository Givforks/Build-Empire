import { config } from '../config.js';
import type { PreferredDate, User } from '../types.js';

type BriefPhase = 'pre-approval' | 'post-approval';

type BriefContext = {
  phase: BriefPhase;
  prompt: string;
  appointmentTopic?: string;
  appointmentStatus?: string;
  preferredDates?: PreferredDate[];
  superuser?: {
    fullName?: string;
    rank?: string;
    specializations?: string[];
  };
};

function formatPreferredDates(preferredDates?: PreferredDate[]) {
  if (!preferredDates?.length) return 'Timeline to be confirmed.';
  return preferredDates
    .map((item) => `${item.date} at ${item.timeSlots.length > 0 ? item.timeSlots.join(', ') : 'time TBD'}`)
    .join('; ');
}

function buildFallbackBrief(input: BriefContext): string {
  const summary = input.prompt.trim() || input.appointmentTopic?.trim() || 'No client request provided yet.';
  const topic = input.appointmentTopic?.trim() || summary;
  const specializations = input.superuser?.specializations?.length
    ? input.superuser.specializations.join(', ')
    : 'General advisory';
  const advisor = input.superuser?.fullName
    ? `${input.superuser.fullName}${input.superuser.rank ? ` (${input.superuser.rank})` : ''}`
    : 'Superuser';

  const lines = ['# Meeting Brief', '', '## Client Request Summary', summary];
  if (input.phase === 'post-approval') {
    lines.push(
      '',
      '## Key Topics',
      `- Core objective: ${topic}`,
      `- Expected outcomes: concrete action plan with ${advisor}`,
      `- Timeline & status: ${formatPreferredDates(input.preferredDates)}${input.appointmentStatus ? ` | ${input.appointmentStatus}` : ''}`,
      '',
      '## Suggested Questions for Superuser',
      `1. What is the highest-leverage next step for ${topic}?`,
      `2. How should we sequence execution over the next 30 days given ${specializations}?`,
      '3. What technical or operational risks should be mitigated first?',
      '',
      '## Proposed Agenda',
      '1. Context & objectives',
      '2. Technical & operational deep dive',
      '3. Specialist recommendations',
      '4. 30-day execution plan',
      '',
      '## Recommended Answers',
      `- Highest-leverage next step: align the session around the core decision driving ${topic.toLowerCase()}.`,
      `- Next 30 days: sequence execution around ${specializations} and the confirmed consultation timeline.`,
      '- Key risk mitigation: avoid scope expansion and lock in clear milestone ownership.'
    );
  }
  return lines.join('\n');
}

export async function buildMeetingBrief(input: BriefContext): Promise<string> {
  if (!config.LLM_API_KEY) {
    return buildFallbackBrief(input);
  }

  const advisor = input.superuser?.fullName
    ? `${input.superuser.fullName} (${input.superuser.rank || 'Specialist'} — ${(input.superuser.specializations || []).join(', ')})`
    : 'Assigned Specialist';

  const systemPrompt =
    'You are an executive technical advisor for GivenchiCodes. Write a concise, actionable Markdown meeting brief with sections: # Meeting Brief, ## Client Request Summary, ## Key Topics, ## Suggested Questions, and ## 30-Day Action Plan.';

  const userPrompt = `Phase: ${input.phase}
Topic: ${input.appointmentTopic || 'General Consultation'}
Client Notes: ${input.prompt}
Advisor: ${advisor}
Preferred Dates: ${formatPreferredDates(input.preferredDates)}`;

  try {
    const res = await fetch(`${config.LLM_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: config.LLM_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.4,
      }),
    });

    if (!res.ok) return buildFallbackBrief(input);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() || buildFallbackBrief(input);
  } catch {
    return buildFallbackBrief(input);
  }
}

export function recommendBestSpecialist(topic: string, superusers: User[]) {
  const keywords = topic.toLowerCase().split(/\W+/).filter((w) => w.length > 2);

  const scored = superusers
    .filter((u) => u.role === 'superuser' && u.isActive !== false)
    .map((u) => {
      const specs = (u.specializations || []).map((s) => s.toLowerCase());
      const score = keywords.reduce(
        (acc, kw) => acc + (specs.some((s) => s.includes(kw) || kw.includes(s)) ? 10 : 0),
        1
      );
      return {
        id: u.id,
        fullName: u.fullName,
        rank: u.rank,
        specializations: u.specializations || [],
        matchScore: score,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  return scored[0] || null;
}