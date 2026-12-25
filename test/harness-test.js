;(async () => {
  const results = []
  const pass = (name, condition, detail) => {
    results.push((condition ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + detail : ''))
  }

  const stage = document.getElementById('stage')
  const viewport = document.getElementById('viewport')
  const image = document.getElementById('image')
  const bitmap = document.getElementById('bitmap')
  const overlay = document.getElementById('overlay')
  const overlayText = document.getElementById('overlay-text')
  const hint = document.getElementById('hint')

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  const waitFor = async (predicate, timeout = 5000) => {
    const start = performance.now()
    while (performance.now() - start < timeout) {
      if (predicate()) return true
      await sleep(25)
    }
    return false
  }

  /* The size the viewer reports for the file: an SVG's viewBox size can differ
     from image.naturalWidth, so the viewer publishes what it uses. */
  const sourceSize = () => ({
    width: Number(stage.dataset.sourceWidth) || Number(image.dataset.sourceWidth) || image.naturalWidth,
    height: Number(stage.dataset.sourceHeight) || Number(image.dataset.sourceHeight) || image.naturalHeight
  })

  const visibleSource = () => (stage.dataset.source === 'bitmap' ? bitmap : image)

  /* Rasters scale through the stage transform, vectors grow the img box, so the
     scale comes from whichever one the file type uses. */
  const read = () => {
    const match = /^translate\((-?[\d.]+)px, (-?[\d.]+)px\)(?: scale\(([\d.]+)\))?$/.exec(
      stage.style.transform
    )
    if (!match) return null
    const base = sourceSize().width
    const scale = match[3] !== undefined ? Number(match[3]) : image.getBoundingClientRect().width / base
    return { x: Number(match[1]), y: Number(match[2]), s: scale }
  }

  const wheel = (init) =>
    viewport.dispatchEvent(
      new WheelEvent('wheel', Object.assign({ deltaMode: 0, bubbles: true, cancelable: true }, init))
    )

  const pointer = (type, init) =>
    viewport.dispatchEvent(
      new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true }, init))
    )

  const press = (key, init) =>
    window.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, init)))

  const finish = () => {
    const failed = results.some((line) => line.startsWith('FAIL'))
    document.title = failed ? 'FAILED' : 'OK'
    const pre = document.createElement('pre')
    pre.id = 'results'
    pre.textContent = results.join('\n')
    document.body.appendChild(pre)
  }

  const sendBytes = (fileType, bytes) => {
    window.__send({
      readOnly: true,
      fileType,
      content: { kind: 'bytes', bytes: bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes }
    })
  }

  const expectRejectedDocument = async (label, fileType, bytes, pattern) => {
    const beforeText = overlayText.textContent
    sendBytes(fileType, bytes)
    const shown = await waitFor(
      () =>
        overlay.classList.contains('visible') &&
        overlayText.textContent !== beforeText &&
        pattern.test(overlayText.textContent),
      10000
    )
    pass(label, shown, overlayText.textContent)
  }

  const runEdges = async () => {
    const loaded = await waitFor(
      () => (stage.dataset.render || '') !== '' && read() !== null && !overlay.classList.contains('visible'),
      5000
    )
    pass('the edge-case document loads', loaded, overlayText.textContent)
    if (!loaded) return

    const saveButton = document.getElementById('save')
    window.__failSave = true
    const savesBeforeFailure = (window.__saves || []).length
    saveButton.click()
    const failed = await waitFor(
      () => hint.classList.contains('visible') && /Could not save/.test(hint.textContent),
      5000
    )
    pass(
      'a failed save shows a hint without covering the image',
      failed && !overlay.classList.contains('visible'),
      hint.textContent
    )
    pass('a failed save does not claim success', (window.__saves || []).length === savesBeforeFailure + 1)
    window.__failSave = false

    const tga = new Uint8Array(18)
    tga[2] = 2
    tga[12] = 0xff
    tga[13] = 0xff
    tga[14] = 0xff
    tga[15] = 0xff
    tga[16] = 24
    await expectRejectedDocument('an oversized TGA header is rejected before allocating', 'tga', tga, /safety limit/i)

    const qoi = new Uint8Array(22)
    qoi.set([0x71, 0x6f, 0x69, 0x66])
    const qoiView = new DataView(qoi.buffer)
    qoiView.setUint32(4, 100000, false)
    qoiView.setUint32(8, 100000, false)
    await expectRejectedDocument('an oversized QOI header is rejected before allocating', 'qoi', qoi, /safety limit/i)

    await expectRejectedDocument(
      'an oversized PNM header is rejected before allocating',
      'ppm',
      new TextEncoder().encode('P6\n100000 100000\n255\n'),
      /safety limit/i
    )

    const psd = new Uint8Array(26)
    psd.set([0x38, 0x42, 0x50, 0x53])
    const psdView = new DataView(psd.buffer)
    psdView.setUint16(4, 1, false)
    psdView.setUint16(12, 3, false)
    psdView.setUint32(14, 100000, false)
    psdView.setUint32(18, 100000, false)
    psdView.setUint16(22, 8, false)
    psdView.setUint16(24, 3, false)
    await expectRejectedDocument('an oversized PSD header is rejected before allocating', 'psd', psd, /safety limit/i)

    const zeros = new Uint8Array(33 * 1024 * 1024)
    const compressed = new Blob([zeros]).stream().pipeThrough(new CompressionStream('gzip'))
    const bomb = await new Response(compressed).arrayBuffer()
    await expectRejectedDocument(
      'an SVGZ gzip bomb stops at the decompression limit',
      'svgz',
      bomb,
      /larger than the 32 MiB preview limit/i
    )

    const savesBeforeLarge = (window.__saves || []).length
    window.__send({
      readOnly: true,
      fileType: 'tga',
      content: { kind: 'bytes', bytes: new ArrayBuffer(64 * 1024 * 1024 + 1) }
    })
    saveButton.click()
    const limited = await waitFor(() => /64 MiB/.test(hint.textContent), 3000)
    pass(
      'a copy over 64 MiB is refused before Orca sees it',
      limited && (window.__saves || []).length === savesBeforeLarge,
      hint.textContent
    )
    pass('the limit cases raise no uncaught errors', (window.__errors || []).length === 0, JSON.stringify(window.__errors || []))
  }

  /* One pass over every extra format: each one is sent as a document, drawn,
     and checked for size and for the vector/raster path it should take. */
  const runFormats = async () => {
    const formats = [
      { name: 'Graphviz DOT', file: 'sample.dot', kind: 'text', fileType: 'dot', vector: true, width: 100, height: 30 },
      { name: 'nomnoml', file: 'sample.nomnoml', kind: 'text', fileType: 'nomnoml', vector: true, width: 80, height: 80 },
      { name: 'Vega-Lite', file: 'sample.vl.json', kind: 'text', fileType: 'vl.json', vector: true, width: 60, height: 100 },
      { name: 'Vega', file: 'sample.vg.json', kind: 'text', fileType: 'vg.json', vector: true, width: 100, height: 60 },
      { name: 'SVGZ', file: 'sample.svgz', kind: 'bytes', fileType: 'svgz', vector: true, width: 400, height: 200 },
      { name: 'TIFF', file: 'sample.tif', kind: 'bytes', fileType: 'tif', vector: false, width: 40, height: 30, colors: true },
      { name: 'PSD', file: 'sample.psd', kind: 'bytes', fileType: 'psd', vector: false, width: 40, height: 30, colors: true },
      { name: 'JPEG XL', file: 'sample.jxl', kind: 'bytes', fileType: 'jxl', vector: false, width: 40, height: 30, colors: true },
      { name: 'TGA', file: 'sample.tga', kind: 'bytes', fileType: 'tga', vector: false, width: 40, height: 30, colors: true },
      { name: 'TGA (RLE)', file: 'sample-rle.tga', kind: 'bytes', fileType: 'tga', vector: false, width: 40, height: 30, colors: true },
      { name: 'PPM', file: 'sample.ppm', kind: 'bytes', fileType: 'ppm', vector: false, width: 40, height: 30, colors: true },
      { name: 'PPM (ASCII)', file: 'sample-ascii.ppm', kind: 'text', fileType: 'ppm', vector: false, width: 40, height: 30, colors: true },
      { name: 'PGM', file: 'sample.pgm', kind: 'bytes', fileType: 'pgm', vector: false, width: 40, height: 30 },
      { name: 'PBM', file: 'sample.pbm', kind: 'bytes', fileType: 'pbm', vector: false, width: 40, height: 30 },
      { name: 'QOI', file: 'sample.qoi', kind: 'bytes', fileType: 'qoi', vector: false, width: 40, height: 30, colors: true },
      { name: 'CUR', file: 'sample.cur', kind: 'bytes', fileType: 'cur', vector: false, width: 30, height: 30, colors: true }
    ]

    /* Let the initial document land before replacing it. */
    await waitFor(
      () => (stage.dataset.render || '') !== '' && read() !== null && !overlay.classList.contains('visible'),
      5000
    )

    for (const format of formats) {
      const before = stage.dataset.render || ''
      const content =
        format.kind === 'text'
          ? { kind: 'text', text: await (await fetch('./formats/' + format.file)).text() }
          : { kind: 'bytes', bytes: await (await fetch('./formats/' + format.file)).arrayBuffer() }
      /* Orca sends a file type only with bytes documents; text sources carry
         the type in their own syntax. */
      window.__send({
        readOnly: true,
        ...(format.kind === 'bytes' ? { fileType: format.fileType } : {}),
        content
      })
      const drawn = await waitFor(
        () =>
          (stage.dataset.render || '') !== '' &&
          stage.dataset.render !== before &&
          read() !== null &&
          !overlay.classList.contains('visible'),
        20000
      )
      const size = sourceSize()
      pass(format.name + ' loads', drawn, 'size=' + size.width + 'x' + size.height + ' overlay=' + overlay.textContent)
      if (!drawn) continue
      pass(
        format.name + ' draws at its own size',
        size.width >= format.width && size.height >= format.height,
        size.width + 'x' + size.height
      )
      pass(
        format.name + (format.vector ? ' uses the vector path' : ' uses the raster path'),
        format.vector
          ? !stage.style.transform.includes('scale(')
          : stage.style.transform.includes('scale('),
        stage.style.transform
      )
      if (!format.vector && format.fileType !== 'cur') {
        pass(
          format.name + ' draws directly on the bitmap canvas',
          stage.dataset.source === 'bitmap' && !bitmap.hidden && image.hidden,
          'source=' + stage.dataset.source + ' bitmapHidden=' + bitmap.hidden + ' imageHidden=' + image.hidden
        )
      }
      if (format.colors) {
        /* Every colour sample is a red (top) -> blue (bottom) gradient, so a
           swapped channel (RGBA vs BGRA) or a row-order flip shows up here. */
        const probe = document.createElement('canvas')
        probe.width = Math.round(size.width)
        probe.height = Math.round(size.height)
        const context = probe.getContext('2d')
        context.drawImage(visibleSource(), 0, 0)
        const top = context.getImageData(0, 0, 1, 1).data
        const bottom = context.getImageData(0, probe.height - 1, 1, 1).data
        pass(
          format.name + ' keeps its colours',
          top[0] > top[2] + 20 && bottom[2] > bottom[0] + 20,
          'top=' + Array.from(top).slice(0, 3).join(',') + ' bottom=' + Array.from(bottom).slice(0, 3).join(',')
        )
      }
      if (format.name === 'TGA') {
        const exportPng = document.getElementById('export-png')
        const exportSvg = document.getElementById('export-svg')
        pass(
          'a decoded format offers PNG export only',
          !exportPng.hidden && !exportPng.disabled && exportSvg.hidden,
          'pngHidden=' + exportPng.hidden + ' svgHidden=' + exportSvg.hidden
        )
        const savesBefore = (window.__saves || []).length
        exportPng.click()
        const asked = await waitFor(() => (window.__saves || []).length === savesBefore + 1, 5000)
        const exportCall = asked ? window.__saves[savesBefore] : null
        pass('decoded PNG export asks the host to save', Boolean(exportCall))
        if (exportCall) {
          const bytes = exportCall.data instanceof ArrayBuffer ? new Uint8Array(exportCall.data) : null
          pass(
            'decoded PNG export writes a PNG',
            bytes !== null && bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50,
            bytes ? bytes.length + ' bytes' : 'not a buffer'
          )
          pass(
            'decoded PNG export names and types a PNG',
            exportCall.suggestedName === 'image.png' && exportCall.mimeType === 'image/png',
            exportCall.suggestedName + ' ' + exportCall.mimeType
          )
          const exportedBitmap = await createImageBitmap(new Blob([exportCall.data], { type: 'image/png' }))
          pass(
            'decoded PNG export keeps the image size',
            exportedBitmap.width === Math.round(size.width) && exportedBitmap.height === Math.round(size.height),
            exportedBitmap.width + 'x' + exportedBitmap.height
          )
          exportedBitmap.close()
        }
      }
      if (format.fileType === 'dot') {
        document.documentElement.classList.add('dark')
        window.__sendTheme()
        pass(
          'Graphviz inverts under a dark theme',
          image.style.filter.indexOf('invert') !== -1,
          image.style.filter
        )
        document.documentElement.classList.remove('dark')
        window.__sendTheme()
        pass('Graphviz drops the filter on a light theme', image.style.filter === '', image.style.filter)
      }
    }

    pass(
      'the format matrix had no uncaught errors',
      (window.__errors || []).length === 0,
      JSON.stringify(window.__errors || [])
    )
  }

  if (window.__kind === 'formats') {
    await runFormats()
    finish()
    return
  }

  if (window.__kind === 'edges') {
    await runEdges()
    finish()
    return
  }

  const loaded = await waitFor(
    () => read() !== null && image.naturalWidth > 0,
    window.__kind === 'mmd' ? 20000 : 5000
  )
  pass(
    'image loads and the view is applied',
    loaded,
    loaded
      ? ''
      : 'overlay=' + overlayText.textContent + ' errors=' + JSON.stringify(window.__errors || [])
  )
  if (!loaded) {
    finish()
    return
  }

  const size = sourceSize()
  const nw = size.width
  const nh = size.height
  const initial = read()
  const vw = viewport.clientWidth
  const vh = viewport.clientHeight

  pass(
    'fit keeps the whole image inside the viewport',
    initial.s * nw <= vw + 0.5 && initial.s * nh <= vh + 0.5,
    nw + 'x' + nh + ' at ' + initial.s.toFixed(3) + ' in ' + vw + 'x' + vh
  )
  pass(
    'fit centers the image',
    Math.abs(initial.x - (vw - nw * initial.s) / 2) < 0.75 &&
      Math.abs(initial.y - (vh - nh * initial.s) / 2) < 0.75
  )
  pass(
    'the canvas announces the image size',
    String(viewport.getAttribute('aria-label') || '').includes(String(Math.round(nw))),
    viewport.getAttribute('aria-label')
  )

  /* The toolbar offers a copy only when the host has a save dialog, and the
     copy carries the document Orca sent, not what the viewer drew. */
  const saveButton = document.getElementById('save')
  pass('Save appears when the host can save a copy', !saveButton.hidden && !saveButton.disabled)
  saveButton.click()
  const asked = await waitFor(() => (window.__saves || []).length === 1, 5000)
  const call = asked ? window.__saves[0] : null
  pass('Save asks the host to save', Boolean(call))
  if (call) {
    if (window.__kind === 'png' || window.__kind === 'formats') {
      const bytes = call.data instanceof ArrayBuffer ? new Uint8Array(call.data) : null
      pass(
        'Save hands over the original bytes',
        bytes !== null &&
          bytes.length === window.__pngBytes().byteLength &&
          bytes[0] === 0x89 &&
          bytes[1] === 0x50,
        bytes ? bytes.length + ' bytes' : 'not a buffer'
      )
      pass(
        'Save names and types a raster copy',
        call.suggestedName === 'image.png' && call.mimeType === 'image/png',
        call.suggestedName + ' ' + call.mimeType
      )
    } else if (window.__kind === 'mmd') {
      pass(
        'Save hands over the Mermaid source',
        typeof call.data === 'string' && call.data.indexOf('flowchart') === 0,
        typeof call.data
      )
      pass(
        'Save names and types a diagram copy',
        call.suggestedName === 'diagram.mmd' && call.mimeType === 'text/plain',
        call.suggestedName + ' ' + call.mimeType
      )
    } else {
      pass(
        'Save hands over the SVG source',
        typeof call.data === 'string' && call.data.indexOf('<svg') !== -1,
        typeof call.data
      )
      pass(
        'Save names and types a vector copy',
        call.suggestedName === 'image.svg' && call.mimeType === 'image/svg+xml',
        call.suggestedName + ' ' + call.mimeType
      )
    }
  }

  const exportPng = document.getElementById('export-png')
  const exportSvg = document.getElementById('export-svg')
  pass('PNG export appears after the image loads', !exportPng.hidden && !exportPng.disabled)
  if (window.__kind === 'png') {
    pass('SVG export is hidden for a raster image', exportSvg.hidden)
  } else {
    pass('SVG export appears for a vector image', !exportSvg.hidden && !exportSvg.disabled)
  }
  const savesBeforePng = (window.__saves || []).length
  exportPng.click()
  const pngAsked = await waitFor(() => (window.__saves || []).length === savesBeforePng + 1, 5000)
  const pngCall = pngAsked ? window.__saves[savesBeforePng] : null
  pass('PNG export asks the host to save', Boolean(pngCall))
  if (pngCall) {
    const bytes = pngCall.data instanceof ArrayBuffer ? new Uint8Array(pngCall.data) : null
    pass(
      'PNG export writes a PNG',
      bytes !== null && bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50,
      bytes ? bytes.length + ' bytes' : 'not a buffer'
    )
    const expectedPngName = window.__kind === 'mmd' ? 'diagram.png' : 'image.png'
    pass(
      'PNG export names and types a PNG',
      pngCall.suggestedName === expectedPngName && pngCall.mimeType === 'image/png',
      pngCall.suggestedName + ' ' + pngCall.mimeType
    )
    const exportedPng = await createImageBitmap(new Blob([pngCall.data], { type: 'image/png' }))
    pass(
      'PNG export keeps the image size',
      exportedPng.width === Math.round(nw) && exportedPng.height === Math.round(nh),
      exportedPng.width + 'x' + exportedPng.height + ' expected ' + Math.round(nw) + 'x' + Math.round(nh)
    )
    exportedPng.close()
  }
  if (window.__kind !== 'png') {
    const savesBeforeSvg = (window.__saves || []).length
    exportSvg.click()
    const svgAsked = await waitFor(() => (window.__saves || []).length === savesBeforeSvg + 1, 5000)
    const svgCall = svgAsked ? window.__saves[savesBeforeSvg] : null
    pass('SVG export asks the host to save', Boolean(svgCall))
    if (svgCall) {
      pass(
        'SVG export hands over SVG markup',
        typeof svgCall.data === 'string' && svgCall.data.indexOf('<svg') !== -1,
        typeof svgCall.data
      )
      const expectedSvgName = window.__kind === 'mmd' ? 'diagram.svg' : 'image.svg'
      pass(
        'SVG export names and types an SVG',
        svgCall.suggestedName === expectedSvgName && svgCall.mimeType === 'image/svg+xml',
        svgCall.suggestedName + ' ' + svgCall.mimeType
      )
    }
  }

  const isVector = window.__kind !== 'png'
  if (window.__kind === 'svg-viewbox') {
    pass(
      'a viewBox-only SVG uses its viewBox size',
      Math.round(nw) === 400 && Math.round(nh) === 100,
      nw + 'x' + nh
    )
  }
  if (window.__kind === 'mmd') {
    pass(
      'the Mermaid source becomes a diagram, not the browser default',
      Math.round(nw) > 400 && Math.round(nh) > 100,
      nw + 'x' + nh
    )
    const svgMarkup = await (await fetch(image.src)).text()
    pass(
      'Mermaid labels are SVG text, not a foreignObject',
      svgMarkup.indexOf('<text') !== -1 && svgMarkup.indexOf('foreignObject') === -1,
      'texts=' + (svgMarkup.split('<text').length - 1)
    )
  }
  pass(
    isVector ? 'SVG is drawn at the zoomed size, not transform-scaled' : 'a raster keeps the transform scale',
    isVector ? !stage.style.transform.includes('scale(') : stage.style.transform.includes('scale('),
    stage.style.transform
  )

  const cx = Math.round(vw * 0.3)
  const cy = Math.round(vh * 0.35)
  const before = read()
  const imageX = (cx - before.x) / before.s
  const imageY = (cy - before.y) / before.s

  wheel({ deltaY: -100, clientX: cx, clientY: cy })
  const zoomed = read()
  pass('wheel up zooms in', zoomed.s > before.s, before.s.toFixed(3) + ' -> ' + zoomed.s.toFixed(3))

  const imageX2 = (cx - zoomed.x) / zoomed.s
  const imageY2 = (cy - zoomed.y) / zoomed.s
  pass(
    'zoom stays anchored under the pointer',
    Math.abs(imageX2 - imageX) < 0.75 && Math.abs(imageY2 - imageY) < 0.75,
    'dx=' + (imageX2 - imageX).toFixed(2) + ' dy=' + (imageY2 - imageY).toFixed(2)
  )

  const beforePinch = read()
  wheel({ deltaY: -100, ctrlKey: true, clientX: cx, clientY: cy })
  const afterPinch = read()
  pass('ctrl+wheel (pinch) zooms', afterPinch.s > beforePinch.s, beforePinch.s.toFixed(3) + ' -> ' + afterPinch.s.toFixed(3))

  const beforeTrackpad = read()
  wheel({ deltaY: 12, deltaX: 4, clientX: cx, clientY: cy })
  const afterTrackpad = read()
  pass(
    'trackpad scroll pans instead of zooming',
    Math.abs(afterTrackpad.s - beforeTrackpad.s) < 1e-9 &&
      Math.abs(afterTrackpad.x - beforeTrackpad.x + 4) < 1 &&
      Math.abs(afterTrackpad.y - beforeTrackpad.y + 12) < 1,
    'scale ' + afterTrackpad.s.toFixed(3) + ' dx=' + (afterTrackpad.x - beforeTrackpad.x).toFixed(1) + ' dy=' + (afterTrackpad.y - beforeTrackpad.y).toFixed(1)
  )

  const beforeBurst = read()
  wheel({ deltaY: -30, clientX: cx, clientY: cy })
  const afterBurst = read()
  pass(
    'an ambiguous delta inside a trackpad burst pans',
    Math.abs(afterBurst.s - beforeBurst.s) < 1e-9 && Math.abs(afterBurst.y - beforeBurst.y - 30) < 1,
    'scale ' + afterBurst.s.toFixed(3) + ' dy=' + (afterBurst.y - beforeBurst.y).toFixed(1)
  )

  await sleep(250)
  const beforeLone = read()
  wheel({ deltaY: -30, clientX: cx, clientY: cy })
  const afterLone = read()
  pass(
    'the same delta on its own zooms',
    afterLone.s > beforeLone.s,
    beforeLone.s.toFixed(3) + ' -> ' + afterLone.s.toFixed(3)
  )

  const beforeAlt = read()
  wheel({ deltaY: 100, altKey: true, clientX: cx, clientY: cy })
  const afterAlt = read()
  pass(
    'alt+wheel forces pan even on a mouse',
    Math.abs(afterAlt.s - beforeAlt.s) < 1e-9 && Math.abs(afterAlt.y - beforeAlt.y + 100) < 1,
    'scale ' + afterAlt.s.toFixed(3) + ' dy=' + (afterAlt.y - beforeAlt.y).toFixed(1)
  )

  const beforeOut = read()
  wheel({ deltaY: 300, clientX: cx, clientY: cy })
  const zoomedOut = read()
  pass('wheel down zooms out', zoomedOut.s < beforeOut.s, beforeOut.s.toFixed(3) + ' -> ' + zoomedOut.s.toFixed(3))

  const beforeJitter = read()
  pointer('pointerdown', { pointerId: 6, pointerType: 'mouse', button: 0, buttons: 1, clientX: 200, clientY: 200 })
  pointer('pointermove', { pointerId: 6, pointerType: 'mouse', buttons: 1, clientX: 202, clientY: 201 })
  pointer('pointerup', { pointerId: 6, pointerType: 'mouse', clientX: 202, clientY: 201 })
  const afterJitter = read()
  pass(
    'a click below the drag threshold does not pan',
    Math.abs(afterJitter.x - beforeJitter.x) < 1e-6 && Math.abs(afterJitter.y - beforeJitter.y) < 1e-6,
    'dx=' + (afterJitter.x - beforeJitter.x).toFixed(2) + ' dy=' + (afterJitter.y - beforeJitter.y).toFixed(2)
  )

  const panStart = read()
  pointer('pointerdown', { pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1, clientX: 200, clientY: 200 })
  pointer('pointermove', { pointerId: 7, pointerType: 'mouse', buttons: 1, clientX: 260, clientY: 240 })
  pointer('pointerup', { pointerId: 7, pointerType: 'mouse', clientX: 260, clientY: 240 })
  const panned = read()
  pass(
    'drag without a modifier pans',
    Math.abs(panned.x - panStart.x - 60) < 0.75 && Math.abs(panned.y - panStart.y - 40) < 0.75,
    'dx=' + (panned.x - panStart.x).toFixed(1) + ' dy=' + (panned.y - panStart.y).toFixed(1)
  )
  pass('pan keeps the zoom level', Math.abs(panned.s - panStart.s) < 1e-9)

  viewport.dispatchEvent(new MouseEvent('dblclick', { clientX: cx, clientY: cy, bubbles: true, cancelable: true }))
  const reset = read()
  pass('double-click returns to fit', Math.abs(reset.s - initial.s) < 1e-9, reset.s.toFixed(3))

  /* Keyboard: the frame listens on window, so the keys reach it wherever focus is. */
  const beforeKeyIn = read()
  press('+')
  const afterKeyIn = read()
  pass('"+" zooms in', afterKeyIn.s > beforeKeyIn.s, beforeKeyIn.s.toFixed(3) + ' -> ' + afterKeyIn.s.toFixed(3))

  press('-')
  pass('"-" zooms out', Math.abs(read().s - beforeKeyIn.s) < 1e-9, read().s.toFixed(3))

  press('1')
  pass('"1" shows the actual size', Math.abs(read().s - 1) < 0.001, read().s.toFixed(3))

  press('0')
  pass('"0" fits the image', Math.abs(read().s - initial.s) < 1e-9, read().s.toFixed(3))

  const beforeArrow = read()
  press('ArrowRight')
  const afterArrow = read()
  pass(
    'arrow keys pan',
    Math.abs(afterArrow.x - beforeArrow.x - 48) < 0.75,
    'dx=' + (afterArrow.x - beforeArrow.x).toFixed(1)
  )

  press('ArrowRight', { shiftKey: true })
  const afterShiftArrow = read()
  pass(
    'shift+arrow pans further',
    Math.abs(afterShiftArrow.x - afterArrow.x - 160) < 0.75,
    'dx=' + (afterShiftArrow.x - afterArrow.x).toFixed(1)
  )
  press('f')
  pass('"f" fits too', Math.abs(read().s - initial.s) < 1e-9, read().s.toFixed(3))

  /* A pinch reaches the page as many tiny steps, not as one notch, so the same
     distance has to zoom more when it arrives that way: one pinch should land,
     not a dozen of them. */
  press('0')
  const singleStart = read().s
  wheel({ deltaY: -48, ctrlKey: true, clientX: cx, clientY: cy })
  const singleZoom = read().s / singleStart
  press('0')
  const burstStart = read().s
  for (let i = 0; i < 24; i += 1) wheel({ deltaY: -2, ctrlKey: true, clientX: cx, clientY: cy })
  const burstZoom = read().s / burstStart
  pass(
    'a pinch delivered in small steps zooms more than the same distance in one',
    burstZoom > 1.5 && burstZoom > singleZoom * 1.4,
    'one step ' + singleZoom.toFixed(2) + 'x vs 24 tiny steps ' + burstZoom.toFixed(2) + 'x'
  )

  /* Two pointers pinch: 100px apart, then 200px. */
  const beforeSpread = read()
  pointer('pointerdown', { pointerId: 11, pointerType: 'touch', buttons: 1, clientX: 300, clientY: 300 })
  pointer('pointerdown', { pointerId: 12, pointerType: 'touch', buttons: 1, clientX: 400, clientY: 300 })
  pointer('pointermove', { pointerId: 12, pointerType: 'touch', buttons: 1, clientX: 500, clientY: 300 })
  const spread = read()
  pass(
    'two-finger pinch zooms',
    spread.s > beforeSpread.s * 1.5,
    beforeSpread.s.toFixed(3) + ' -> ' + spread.s.toFixed(3)
  )
  pointer('pointerup', { pointerId: 12, pointerType: 'touch', clientX: 500, clientY: 300 })
  pointer('pointerup', { pointerId: 11, pointerType: 'touch', clientX: 300, clientY: 300 })
  press('0')

  /* A document re-sent for an outside change keeps the view the person set up. */
  press('1')
  const beforeRedraw = read()
  const urlBefore = image.getAttribute('src')
  window.__sendDocument()
  const redrawn = await waitFor(() => image.getAttribute('src') !== urlBefore && image.complete)
  pass('a re-sent document loads', redrawn)
  const afterRedraw = read()
  pass(
    'a re-sent document keeps the zoom and pan',
    Math.abs(afterRedraw.s - beforeRedraw.s) < 1e-6 &&
      Math.abs(afterRedraw.x - beforeRedraw.x) < 0.75 &&
      Math.abs(afterRedraw.y - beforeRedraw.y) < 0.75,
    'scale ' + beforeRedraw.s.toFixed(3) + ' -> ' + afterRedraw.s.toFixed(3)
  )

  /* A theme switch changes the colours baked into the diagram, so it is drawn
     again; only Mermaid documents listen for it. */
  if (window.__kind === 'mmd') {
    const beforeTheme = image.dataset.src
    document.documentElement.classList.add('dark')
    window.__sendTheme()
    const themeRedrawn = await waitFor(
      () =>
        image.dataset.src === image.getAttribute('src') &&
        image.dataset.src !== beforeTheme,
      20000
    )
    pass('a theme change redraws the diagram', themeRedrawn)
    document.documentElement.classList.remove('dark')
  }

  /* Last: a broken file leaves the viewer disabled, so nothing may come after. */
  if (window.__kind === 'mmd') {
    window.__sendBrokenMermaid()
    const rejected = await waitFor(
      () => overlay.classList.contains('visible') && /Mermaid/.test(overlayText.textContent),
      20000
    )
    pass('invalid Mermaid shows the parse error', rejected, overlayText.textContent)
    pass(
      'a failed diagram leaves no scratch element',
      !document.querySelector('[id^="dcanvas-mermaid-"]')
    )
  }

  window.__sendBroken()
  const broke = await waitFor(
    () => overlay.classList.contains('visible') && /could not be displayed/.test(overlayText.textContent),
    10000
  )
  pass('an unreadable file shows the message overlay', broke, overlayText.textContent)

  finish()
})()
