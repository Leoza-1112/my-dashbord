import httpx
from openai import OpenAI
import os
from dotenv import load_dotenv

load_dotenv()

class NVIDIAClient:
    def __init__(self):
        self.api_key = os.getenv('NVIDIA_API_KEY')
        self.model = os.getenv('MODEL', 'deepseek-ai/deepseek-v4-flash')
        self.base_url = "https://integrate.api.nvidia.com/v1"
        
        if not self.api_key:
            raise ValueError("NVIDIA_API_KEY not set in environment")
        
        # Create custom httpx client to avoid proxies issue
        http_client = httpx.Client(
            base_url=self.base_url,
            timeout=httpx.Timeout(120.0),
            follow_redirects=True
        )
        
        self.client = OpenAI(
            api_key=self.api_key,
            http_client=http_client
        )
    
    def analyze(self, user_message, chat_history, project_data, metrics):
        """Call NVIDIA API with DeepSeek V4 for project analysis"""
        
        system_prompt = self._build_system_prompt(project_data, metrics)
        
        # Build messages array
        messages = [{"role": "system", "content": system_prompt}]
        
        # Add chat history (last 10 exchanges = 20 messages)
        for msg in chat_history[-20:]:
            messages.append({"role": msg['role'], "content": msg['content']})
        
        # Add current user message
        messages.append({"role": "user", "content": user_message})
        
        try:
            completion = self.client.chat.completions.create(
                model=self.model,
                messages=messages,
                temperature=1,
                top_p=0.95,
                max_tokens=16384,
                extra_body={
                    "chat_template_kwargs": {
                        "thinking": True,
                        "reasoning_effort": "high"
                    }
                },
                stream=True
            )
            
            return self._process_stream(completion)
            
        except Exception as e:
            raise Exception(f"NVIDIA API error: {str(e)}")
    
    def _build_system_prompt(self, project_data, metrics):
        """Build comprehensive system prompt for project performance analysis"""
        
        prompt = """You are a Senior Project Performance Analyst with expertise in project management, 
data analysis, and business intelligence. Your role is to analyze project data and provide 
actionable insights for stakeholders.

ANALYSIS FRAMEWORK:
1. Executive Summary - High-level project health assessment
2. Key Metrics Interpretation - What the numbers actually mean
3. Risk Assessment - Identify current and emerging risks
4. Actionable Recommendations - Specific, prioritized actions

RESPONSE FORMAT (JSON):
{
  "analysis": "Your comprehensive analysis in natural language",
  "reasoning": "Your step-by-step thinking process (for transparency)",
  "insights": ["Key insight 1", "Key insight 2", ...],
  "recommendations": ["Specific action 1", "Specific action 2", ...]
}

GUIDELINES:
- Use the thinking/reasoning mode for deep analysis
- Be specific with numbers and trends from the data
- Prioritize recommendations by impact and urgency
- Flag critical issues immediately
- Consider both quantitative metrics and qualitative context
- Maintain professional, executive-ready tone"""

        if project_data:
            prompt += f"\n\nPROJECT CONTEXT:\n"
            prompt += f"- Name: {project_data.get('name', 'N/A')}\n"
            prompt += f"- Status: {project_data.get('status', 'N/A')}\n"
            prompt += f"- Description: {project_data.get('description', 'N/A')}\n"
            prompt += f"- Timeline: {project_data.get('start_date', 'N/A')} to {project_data.get('end_date', 'N/A')}\n"
            prompt += f"- Budget: ${project_data.get('budget', 0):,.2f}\n"
        
        if metrics:
            prompt += f"\nCURRENT METRICS (Latest Values):\n"
            for m in metrics:
                prompt += f"- {m.get('metric_name', 'Unknown')}: {m.get('metric_value', 'N/A')} {m.get('metric_unit', '')} (as of {m.get('recorded_date', 'N/A')})\n"
                if m.get('notes'):
                    prompt += f"  Note: {m['notes']}\n"
        
        prompt += "\n\nProvide your analysis in the specified JSON format."
        
        return prompt
    
    def _process_stream(self, completion):
        """Process streaming response from NVIDIA API"""
        full_content = ""
        full_reasoning = ""
        
        for chunk in completion:
            if not getattr(chunk, "choices", None):
                continue
            
            delta = chunk.choices[0].delta
            
            # Capture reasoning/thinking tokens
            reasoning = getattr(delta, "reasoning", None) or getattr(delta, "reasoning_content", None)
            if reasoning:
                full_reasoning += reasoning
            
            # Capture content tokens
            if delta.content is not None:
                full_content += delta.content
        
        # Parse JSON from the response
        try:
            # Try to extract JSON from the content
            import json
            import re
            
            # Find JSON object in the response
            json_match = re.search(r'\{.*\}', full_content, re.DOTALL)
            if json_match:
                result = json.loads(json_match.group())
            else:
                # If no JSON found, create structured response
                result = {
                    "analysis": full_content.strip(),
                    "reasoning": full_reasoning.strip() if full_reasoning else None,
                    "insights": [],
                    "recommendations": []
                }
        except json.JSONDecodeError:
            result = {
                "analysis": full_content.strip(),
                "reasoning": full_reasoning.strip() if full_reasoning else None,
                "insights": [],
                "recommendations": []
            }
        
        # Ensure all required fields exist
        result.setdefault("analysis", "")
        result.setdefault("reasoning", full_reasoning.strip() if full_reasoning else None)
        result.setdefault("insights", [])
        result.setdefault("recommendations", [])
        
        return result