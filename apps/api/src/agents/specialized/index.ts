import { TopicAgent } from './topic.agent';
import { IntentDetectionAgent, KeywordResearchAgent, AudienceAnalysisAgent, FactVerificationAgent } from './research-agents';
import { OutlinePlannerAgent, TitleGeneratorAgent } from './planning-agents';
import { BodyWriterAgent, IntroductionWriterAgent, GrammarAgent, ReadabilityAgent } from './refinement-agents';
import { SeoAgent, MetaGeneratorAgent, QualityScoringAgent, HtmlExportAgent } from './seo-and-qa-agents';

export const SPECIALIZED_AGENTS = [
  TopicAgent, IntentDetectionAgent, KeywordResearchAgent, AudienceAnalysisAgent, FactVerificationAgent,
  OutlinePlannerAgent, TitleGeneratorAgent,
  BodyWriterAgent, IntroductionWriterAgent, GrammarAgent, ReadabilityAgent,
  SeoAgent, MetaGeneratorAgent, QualityScoringAgent, HtmlExportAgent,
];

export {
  TopicAgent, IntentDetectionAgent, KeywordResearchAgent, AudienceAnalysisAgent, FactVerificationAgent,
  OutlinePlannerAgent, TitleGeneratorAgent,
  BodyWriterAgent, IntroductionWriterAgent, GrammarAgent, ReadabilityAgent,
  SeoAgent, MetaGeneratorAgent, QualityScoringAgent, HtmlExportAgent,
};
