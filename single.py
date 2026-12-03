"""Bundle the artifact build into one self contained HTML file: styles, script and icon inline."""
import base64, glob, re, sys
src = 'dist-artifact'
out = sys.argv[1] if len(sys.argv) > 1 else 'kovarisk.html'
h = open(f'{src}/index.html').read()
css = open(glob.glob(f'{src}/assets/*.css')[0]).read()
js = open(glob.glob(f'{src}/assets/*.js')[0]).read()
icon = base64.b64encode(open(f'{src}/icon.svg', 'rb').read()).decode()
h = re.sub(r'<link[^>]*rel="stylesheet"[^>]*>', lambda m: '<style>' + css + '</style>', h)
h = re.sub(r'<script[^>]*src="[^"]*"[^>]*></script>', lambda m: '<script type="module">' + js.replace('</script', '<\\/script') + '</script>', h)
h = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', '', h)
h = h.replace('href="icon.svg"', f'href="data:image/svg+xml;base64,{icon}"')
open(out, 'w').write(h)
print(out, len(h))
