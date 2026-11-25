import { createAgentNode } from "../factories/create-agent-node.js";
import { trialQaConfig } from "../configs/trial-qa.config.js";

export const trialQaAgent = createAgentNode(trialQaConfig);
