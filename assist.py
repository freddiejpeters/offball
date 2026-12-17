"""Local-only question routing. The model selects a lesson, never supplies match facts."""
import asyncio, json, os, re
import aiohttp
from temporalio import activity
from temporalio.exceptions import ApplicationError

TOPICS=['shape','zone','press','olmo','ruiz','morata','injury','result','goal','unknown']
MODEL='qwen3:8b'
ENDPOINT='http://127.0.0.1:11434/api/chat'
ENABLED=os.getenv('OFFBALL_AI','on').lower() not in ('0','off','false')
OPTIONS={'temperature':0,'num_predict':28,'num_ctx':2048}
_warming=None

async def preload():
    # Optional local warm-up, never on the match or readiness path.
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=50,connect=1),trust_env=False) as client:
            async with client.post(ENDPOINT,json={'model':MODEL,'stream':False,'keep_alive':'10m',
                                   'options':OPTIONS,'messages':[]},allow_redirects=False) as response:
                await response.read()
                return response.status==200
    except (TimeoutError,aiohttp.ClientError):
        return False

def warm_in_background():
    global _warming
    if ENABLED and (_warming is None or _warming.done()):
        _warming=asyncio.create_task(preload())
    return _warming


def fallback(q):
    q=q.lower()
    for pattern,k in [
        (r'fatigue|injur|hurt|tired|fitness|strain|exhaust','injury'),
        (r'where.*zone|zone|count|measur|shad|pass(es)? into|highlight','zone'),
        (r'score|goal|williams|yamal','goal'),
        (r'won|winner|right|wrong|result|most|how many','result'),
        (r'close down|track the|shut down|screen the|pick up|deal with','press'),
        (r'olmo|number ten|#10|give.and.go|one.two|pocket|between the lines','olmo'),
        (r'ruiz|fabián|fabian','ruiz'),(r'morata|striker','morata'),
        (r'press|england|mark|defend|foden','press'),
        (r'rodri|zubimendi|doubl|pivot|formation|midfield|chang|tactic|spain|half|shape','shape')
    ]:
        if re.search(pattern,q):return k
    return 'unknown'

def validated(text,q):
    try:
        topic=json.loads(text)['topic']
        if topic not in TOPICS: raise ValueError()
    except (ValueError,KeyError,TypeError):
        raise ValueError('Malformed topic')
    expected=fallback(q)
    if expected!='unknown' and expected!=topic: return expected,'rule'
    return topic,'local'

@activity.defn
async def route_question(q:str)->dict:
    if not ENABLED or (_warming is not None and not _warming.done()):
        return {'topic':fallback(q),'source':'guide','attempt':activity.info().attempt}
    schema={'type':'object','properties':{'topic':{'type':'string','enum':TOPICS}},'required':['topic'],'additionalProperties':False}
    body={'model':MODEL,'think':False,'stream':False,'keep_alive':'10m','format':schema,
          'options':OPTIONS,
          'messages':[{'role':'system','content':('Choose the closest football teaching topic. '
            'shape = Spain formation or Rodri change. press = England marking. zone = scoring method. '
            'injury = fatigue or fitness limits. goal = Spain first goal. result = counts or winner. '
            'olmo, ruiz, morata = role of that player. All other requests unknown. Select only a topic.')},
            {'role':'user','content':q}]}
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=3.8),trust_env=False) as session:
            async with session.post(ENDPOINT,json=body,allow_redirects=False) as response:
                if response.status in (429,500,502,503,504): raise ApplicationError('Local engine busy')
                if response.status!=200: raise ValueError('No local model')
                obj=await response.json()
                topic,source=validated(obj['message']['content'],q)
                return {'topic':topic,'source':source,'attempt':activity.info().attempt}
    except TimeoutError:
        warm_in_background()
        return {'topic':fallback(q),'source':'guide','attempt':activity.info().attempt}
    except (aiohttp.ClientError,ValueError,KeyError,TypeError):
        return {'topic':fallback(q),'source':'guide','attempt':activity.info().attempt}
