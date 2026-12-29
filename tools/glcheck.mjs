import { chromium } from 'playwright'
for (const args of [
  ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
  ['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
  ['--enable-unsafe-swiftshader'],
]) {
  try {
    const b = await chromium.launch({ args })
    const p = await b.newPage()
    const r = await p.evaluate(() => {
      const c = document.createElement('canvas')
      const gl = c.getContext('webgl2') || c.getContext('webgl')
      if (!gl) return 'no gl'
      const dbg = gl.getExtension('WEBGL_debug_renderer_info')
      return (gl instanceof WebGL2RenderingContext ? 'webgl2 ' : 'webgl1 ') + (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?')
    })
    console.log(args.join(' '), '=>', r)
    await b.close()
  } catch (e) { console.log(args.join(' '), 'ERR', e.message.split('\n')[0]) }
}
