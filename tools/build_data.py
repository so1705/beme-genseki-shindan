import json,glob,os
os.chdir(os.path.dirname(__file__)+'/..')
out={}
for f in sorted(glob.glob('data/types/*.json')):
    d=json.load(open(f)); out[d['code']]=d
open('data/types-content.js','w').write('// 自動生成：tools/build_data.py（data/types/*.json から）\nwindow.BEME_TYPES = '+json.dumps(out,ensure_ascii=False,indent=1)+';\n')
print(len(out),'types:',' '.join(out))
