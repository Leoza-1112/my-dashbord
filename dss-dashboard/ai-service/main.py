from flask import Flask, request, jsonify
from flask_cors import CORS
import os
import sys
from dotenv import load_dotenv

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from ai_client import NVIDIAClient

load_dotenv()

app = Flask(__name__)
CORS(app, origins="*", methods=["GET", "POST", "OPTIONS"], allow_headers=["Content-Type"])

# Initialize AI client
try:
    ai_client = NVIDIAClient()
    print("[OK] NVIDIA AI Client initialized successfully")
except Exception as e:
    print(f"[ERROR] Failed to initialize AI client: {e}")
    ai_client = None

@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        'status': 'ok',
        'service': 'DSS AI Analysis Service',
        'ai_available': ai_client is not None
    })

@app.route('/analyze', methods=['POST'])
def analyze():
    if not ai_client:
        return jsonify({
            'analysis': 'AI service is not configured. Please set NVIDIA_API_KEY in .env file.',
            'reasoning': None,
            'insights': [],
            'recommendations': []
        }), 503
    
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No JSON data provided'}), 400
        
        user_message = data.get('user_message', '')
        chat_history = data.get('chat_history', [])
        project_data = data.get('project_data')
        metrics = data.get('metrics', [])
        
        if not user_message:
            return jsonify({'error': 'user_message is required'}), 400
        
        # Call AI analysis
        result = ai_client.analyze(user_message, chat_history, project_data, metrics)
        
        return jsonify(result)
        
    except Exception as e:
        print(f"Analysis error: {e}")
        return jsonify({
            'analysis': f'An error occurred during analysis: {str(e)}',
            'reasoning': None,
            'insights': [],
            'recommendations': []
        }), 500

if __name__ == '__main__':
    host = os.getenv('HOST', '0.0.0.0')
    port = int(os.getenv('PORT', 5001))
    print(f"Starting AI service on {host}:{port}")
    app.run(host=host, port=port, debug=True)