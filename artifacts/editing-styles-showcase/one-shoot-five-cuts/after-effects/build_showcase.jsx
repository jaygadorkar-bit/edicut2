(function () {
    var here = new File($.fileName).parent;
    var home = here.parent;
    var repo = home.parent.parent.parent;
    var assets = here.fsName + "/assets";
    var clips = repo.fsName + "/media/videos/Edicut \u2014 One Shoot, Five Cuts";
    var review = new Folder(here.fsName + "/revision-review");
    if (!review.exists) review.create();
    var log = new File(review.fsName + "/build-v2-status.txt");
    var project, sourceBin, matteBin, audioBin, sceneBin, artBin;
    var fps = 24, width = 1920, height = 1080;
    var ink = [0.028, 0.031, 0.039], white = [0.975, 0.96, 0.938];
    var sage = [0.62, 0.76, 0.69], gray = [0.75, 0.74, 0.71];
    var loaded = {};
    var stage = "start";

    var clip = {
        hook: "Creator_raising_camera_lens_ab833a4b",
        reveal: "Creator_raising_camera_lens_5cfae647",
        click: "Camera_focus_pull_on_clapper_f2f32f1f",
        soft: "Camera_focus_pull_on_clapper_0d57b7dc",
        hand: "Hand_turning_camera_lens_focus_64e32659",
        detail: "Hand_turning_camera_lens_focus_78c320c2",
        orbit: "Camera_orbits_tracking_plate_95b833d7",
        product: "Camera_orbits_tracking_plate_a8e13ec4"
    };

    function status(message) {
        log.open("w"); log.encoding = "UTF-8"; log.writeln(message); log.close();
    }
    function frame(t) { return Math.round(t * fps) / fps; }
    function transform(layer, property) { return layer.property("ADBE Transform Group").property(property); }
    function pos(layer) { return transform(layer, "ADBE Position"); }
    function opacity(layer) { return transform(layer, "ADBE Opacity"); }
    function scale(layer) { return transform(layer, "ADBE Scale"); }
    function span(layer, start, end, sourceIn) {
        layer.startTime = frame(start - (sourceIn || 0));
        layer.inPoint = frame(start);
        layer.outPoint = frame(end);
        return layer;
    }
    function newComp(name, duration, w, h) {
        var c = project.items.addComp(name, w || width, h || height, 1, duration, fps);
        c.bgColor = ink;
        c.motionBlur = true;
        c.shutterAngle = 135;
        c.parentFolder = sceneBin;
        return c;
    }
    function importFile(path, bin) {
        if (loaded[path]) return loaded[path];
        var f = new File(path);
        if (!f.exists) throw new Error("Missing asset: " + path);
        var item = project.importFile(new ImportOptions(f));
        item.parentFolder = bin;
        loaded[path] = item;
        return item;
    }
    function take(id) { return importFile(clips + "/" + id + ".mp4", sourceBin); }
    function media(c, item, name, start, end, sourceIn, zoom, center) {
        var l = span(c.layers.add(item), start, end, sourceIn);
        l.name = name;
        l.audioEnabled = false;
        if (zoom) scale(l).setValue([zoom, zoom]);
        if (center) pos(l).setValue(center);
        return l;
    }
    function shot(c, id, name, start, end, sourceIn, zoom, center) {
        return media(c, take(id), name, start, end, sourceIn, zoom || 150, center);
    }
    function ease(prop, time, value, influence) {
        prop.setValueAtTime(frame(time), value);
        var idx = prop.nearestKeyIndex(frame(time));
        var e = new KeyframeEase(0, influence || 62);
        var pair = [e];
        if (prop.propertyValueType === PropertyValueType.TwoD) pair = [e, e];
        if (prop.propertyValueType === PropertyValueType.ThreeD) pair = [e, e, e];
        prop.setTemporalEaseAtKey(idx, pair, pair);
    }
    function fade(l, a, b, target) {
        ease(opacity(l), a, 0, 64);
        ease(opacity(l), b, target === undefined ? 100 : target, 64);
    }
    function slide(l, a, target, x, y, duration, strength) {
        var d = duration || 0.42;
        l.motionBlur = true;
        ease(pos(l), a, [target[0] + x, target[1] + y]);
        ease(pos(l), a + d * 0.63, [target[0] - x * 0.16, target[1] - y * 0.16], 48);
        ease(pos(l), a + d, target);
        fade(l, a, a + d * 0.52, strength);
    }
    function text(c, copy, opt) {
        var l = c.layers.addText(copy);
        l.name = opt.name || copy;
        var sp = l.property("ADBE Text Properties").property("ADBE Text Document");
        var d = sp.value;
        if (app.fonts) {
            var candidates = app.fonts.getFontsByPostScriptName(opt.font || "Impact");
            if (candidates.length) d.fontObject = candidates[0];
            else d.font = opt.font || "Impact";
        } else d.font = opt.font || "Impact";
        d.fontSize = opt.size;
        d.applyFill = !opt.outline;
        d.fillColor = opt.color || white;
        d.applyStroke = !!opt.outline;
        if (opt.outline) { d.strokeColor = opt.color || white; d.strokeWidth = opt.outline; }
        d.tracking = opt.tracking === undefined ? 0 : opt.tracking;
        d.justification = ParagraphJustification.LEFT_JUSTIFY;
        sp.setValue(d);
        var bounds = l.sourceRectAtTime(0, false);
        var anchorX = bounds.left;
        if (opt.align === "center") anchorX += bounds.width / 2;
        if (opt.align === "right") anchorX += bounds.width;
        transform(l, "ADBE Anchor Point").setValue([anchorX, opt.top ? bounds.top : 0]);
        if (opt.fit) scale(l).setValue([100 * opt.fit / bounds.width, 100]);
        span(l, opt.start || 0, opt.end || c.duration);
        var point = [opt.x, opt.y];
        if (opt.enter) slide(l, opt.start || 0, point, opt.dx || 0, opt.dy === undefined ? 36 : opt.dy, opt.enter, opt.alpha);
        else {
            pos(l).setValue(point);
            if (opt.alpha !== undefined) opacity(l).setValue(opt.alpha);
        }
        return l;
    }
    function vector(c, name, start, end) {
        var l = span(c.layers.addShape(), start, end);
        l.name = name;
        pos(l).setValue([0, 0]);
        return l;
    }
    function vectorGroup(l, name) {
        var group = l.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
        group.name = name;
        return group.property("ADBE Vectors Group");
    }
    function fill(g, color) {
        g.addProperty("ADBE Vector Graphic - Fill").property("ADBE Vector Fill Color").setValue(color);
    }
    function stroke(g, color, thickness) {
        var s = g.addProperty("ADBE Vector Graphic - Stroke");
        s.property("ADBE Vector Stroke Color").setValue(color);
        s.property("ADBE Vector Stroke Width").setValue(thickness);
        s.property("ADBE Vector Stroke Line Cap").setValue(2);
    }
    function box(l, name, at, size, color, radius, outline) {
        var g = vectorGroup(l, name);
        var b = g.addProperty("ADBE Vector Shape - Rect");
        b.property("ADBE Vector Rect Position").setValue(at);
        b.property("ADBE Vector Rect Size").setValue(size);
        b.property("ADBE Vector Rect Roundness").setValue(radius || 0);
        if (outline) stroke(g, color, outline);
        else fill(g, color);
    }
    function ellipse(l, name, at, size, color, outline) {
        var g = vectorGroup(l, name);
        var e = g.addProperty("ADBE Vector Shape - Ellipse");
        e.property("ADBE Vector Ellipse Position").setValue(at);
        e.property("ADBE Vector Ellipse Size").setValue(size);
        if (outline) stroke(g, color, outline);
        else fill(g, color);
        return g;
    }
    function path(l, name, points, color, thickness, closed, drawAt) {
        var g = vectorGroup(l, name);
        var sh = new Shape();
        sh.vertices = points;
        sh.closed = !!closed;
        g.addProperty("ADBE Vector Shape - Group").property("ADBE Vector Shape").setValue(sh);
        if (thickness) stroke(g, color, thickness);
        else fill(g, color);
        if (drawAt !== undefined) {
            var trim = g.addProperty("ADBE Vector Filter - Trim").property("ADBE Vector Trim End");
            ease(trim, drawAt, 0);
            ease(trim, drawAt + 0.48, 100);
        }
    }
    function solid(c, name, color, start, end) {
        return span(c.layers.addSolid(color, name, c.width, c.height, 1, c.duration), start, end);
    }
    function cover(c, name, color, points, start, end, strength) {
        var l = vector(c, name, start, end);
        path(l, name, points, color, 0, true);
        if (strength !== undefined) opacity(l).setValue(strength);
        return l;
    }
    function lede(c, number, copy, x, y, start, end, dark) {
        var pill = vector(c, "Chapter " + number + " marker", start, end);
        box(pill, "Accent", [x + 16, y - 9], [32, 4], sage, 2);
        fade(pill, start, start + 0.24);
        text(c, number + "  /  " + copy, {size: 26, x: x + 52, y: y, start: start, end: end, enter: 0.30, dx: 15, dy: 0, font: "Consolas-Bold", tracking: 76, color: dark ? ink : white});
    }
    function line(c, copy, x, y, start, end, opt) {
        opt = opt || {};
        return text(c, copy, {size: opt.size || 40, x: x, y: y, start: start, end: end, font: opt.font || "Arial-BoldMT", tracking: opt.tracking, color: opt.color || white, align: opt.align, enter: opt.enter || 0.38, dy: opt.dy, dx: opt.dx, alpha: opt.alpha});
    }
    function matteForeground(c, base, id, start, end, sourceIn, zoom, center) {
        var matte = media(c, importFile(assets + "/" + id + "-luma.mov", matteBin), "Luma matte | subject silhouette", start, end, sourceIn, zoom, center);
        var duplicate = media(c, take(id), "Foreground | isolate actor above typography", start, end, sourceIn, zoom, center);
        duplicate.setTrackMatte(matte, TrackMatteType.LUMA);
        matte.enabled = false;
        return duplicate;
    }
    function texture(c) {
        return media(c, importFile(assets + "/edicut-matte-texture.png", artBin), "Edicut matte texture", 0, c.duration, 0, 100, [960, 540]);
    }
    function logo(c, center, w, start, end) {
        var item = importFile(assets + "/edicut-white.png", artBin);
        return media(c, item, "Edicut white logo | transparent", start, end, 0, 100 * w / item.width, center);
    }
    function oval(x, y, rx, ry) {
        var p = new Shape();
        var kx = rx * 0.552285, ky = ry * 0.552285;
        p.vertices = [[x, y - ry], [x + rx, y], [x, y + ry], [x - rx, y]];
        p.inTangents = [[-kx, 0], [0, -ky], [kx, 0], [0, ky]];
        p.outTangents = [[kx, 0], [0, ky], [-kx, 0], [0, -ky]];
        p.closed = true;
        return p;
    }
    function liftedLens(c, center) {
        var foreground = shot(c, clip.hook, "Lens foreground | hand-keyed occlusion", 1.04, 4, 1.79, 162, center);
        var mask = foreground.property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
        mask.name = "Held lens contour";
        mask.property("ADBE Mask Feather").setValue([4, 4]);
        var contour = mask.property("ADBE Mask Shape");
        var poses = [
            [1.79, 603, 515, 50, 65], [2.00, 614, 524, 54, 66],
            [2.45, 639, 389, 67, 91], [2.68, 636, 351, 72, 99],
            [2.90, 658, 318, 77, 100], [3.08, 654, 313, 90, 108],
            [3.28, 646, 326, 97, 103], [3.50, 646, 322, 101, 103],
            [3.67, 648, 320, 109, 109], [3.90, 642, 322, 119, 117],
            [4.125, 644, 323, 123, 123], [4.33, 643, 325, 137, 133],
            [4.54, 641, 329, 151, 149], [4.66, 638, 332, 157, 152],
            [4.83, 631, 339, 160, 159]
        ];
        for (var i = 0; i < poses.length; i++) {
            var p = poses[i];
            contour.setValueAtTime(frame(p[0] - 0.75), oval(p[1], p[2], p[3], p[4]));
        }
    }
    function matteIris(c, cut, radius, center, reversed) {
        var l = solid(c, "Lens iris | " + (reversed ? "open" : "close"), [0.025, 0.024, 0.025], cut - (reversed ? 0 : 0.48), cut + (reversed ? 0.48 : 0));
        var m = l.property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
        m.maskMode = MaskMode.SUBTRACT;
        m.property("ADBE Mask Feather").setValue([14, 14]);
        var p = m.property("ADBE Mask Shape");
        var from = reversed ? radius : 1600;
        var to = reversed ? 1600 : radius;
        p.setValueAtTime(frame(cut - (reversed ? 0 : 0.48)), oval(center[0], center[1], from, from));
        p.setValueAtTime(frame(cut + (reversed ? 0.48 : 0)), oval(center[0], center[1], to, to));
    }

    function opening() {
        var c = newComp("00 / One Shoot - masked title", 4);
        var center = [960, 540];
        var base = shot(c, clip.hook, "Hero camera lift", 0, 4, 0.75, 162, center);
        var headline = text(c, "ONE SHOOT", {size: 254, fit: 1090, x: 108, y: 470, start: 0.16, end: 3.78, enter: 0.55, dy: 66});
        var initialWidth = scale(headline).value[0];
        ease(scale(headline), 0.76, [initialWidth, 100]);
        ease(scale(headline), 2.17, [initialWidth * 1.29, 100]);
        text(c, "FIVE CUTS", {size: 175, fit: 925, x: 110, y: 633, start: 0.78, end: 3.78, enter: 0.53, dy: 74, color: sage});
        matteForeground(c, base, clip.hook, 0, 4, 0.75, 162, center);
        liftedLens(c, center);
        var lockup = logo(c, [108 + 60, 108 + 22], 120, 0, 3.83);
        fade(lockup, 0.04, 0.32);
        matteIris(c, 4, 42, [1020, 475], false);
        return c;
    }

    function youtube() {
        var c = newComp("01 / YouTube - the build", 6);
        shot(c, clip.reveal, "Hold the wider angle", 0, 4.48, 0.18, 153, [966, 540]);
        lede(c, "01", "YOUTUBE EDITING", 111, 171, 0.36, 4.48);
        text(c, "BUILD TO", {size: 159, fit: 730, x: 109, y: 450, start: 0.47, end: 4.48, enter: 0.48});
        text(c, "THE REVEAL", {size: 151, fit: 820, x: 109, y: 596, start: 0.80, end: 4.48, enter: 0.52, color: sage});
        var progress = vector(c, "Reveal timing line", 1.2, 4.48);
        path(progress, "Guide", [[111, 710], [780, 710]], gray, 2);
        path(progress, "Sage progress", [[111, 710], [780, 710]], sage, 4, false, 1.24);
        var dot = vector(c, "Reveal playhead", 1.24, 4.48);
        ellipse(dot, "Playhead", [111, 710], [16, 16], white);
        ease(pos(dot), 1.24, [0, 0]); ease(pos(dot), 1.72, [669, 0]);
        shot(c, clip.click, "Clapper focus insert", 4.48, 6, 2.62, 178, [968, 540]);
        matteIris(c, 0, 42, [1020, 475], true);
        return c;
    }

    function shortform() {
        var c = newComp("02 / Short form - upfront reveal", 6);
        texture(c);
        shot(c, clip.reveal, "Start on the lens reveal", 0, 1.22, 5.23, 155, [960, 540]);
        text(c, "REVEAL FIRST", {size: 127, fit: 1215, align: "center", x: 960, y: 914, start: 0.08, end: 1.23, enter: 0.34});
        var portrait = newComp("02a / Vertical reframing", 4.8, 465, 826);
        shot(portrait, clip.hook, "Reframe the lens to 9:16", 0, 2.45, 2.35, 130, [152, 413]);
        shot(portrait, clip.reveal, "Match action into the push", 2.45, 4.8, 4.23, 124, [254, 415]);
        var panel = media(c, portrait, "Animated 9:16 extract", 1.21, 6, 0, 97, [1398, 535]);
        slide(panel, 1.21, [1398, 535], 100, 38, 0.53);
        var edge = vector(c, "Vertical crop border", 1.21, 6);
        box(edge, "Keyline", [1398, 535], [455, 805], white, 0, 2);
        slide(edge, 1.21, [0, 0], 100, 38, 0.53, 73);
        lede(c, "02", "SHORT-FORM EDITING", 111, 211, 1.39, 6);
        text(c, "CUT TO", {size: 206, fit: 706, x: 106, y: 470, start: 1.52, enter: 0.49});
        text(c, "THE POINT", {size: 161, fit: 805, x: 107, y: 621, start: 1.73, enter: 0.53, color: sage});
        line(c, "The payoff comes first.", 112, 735, 2.03, 6, {size: 42});
        var format = vector(c, "Crop format rule", 2.02, 6);
        path(format, "Rule", [[114, 831], [854, 831]], gray, 2, false, 2.04);
        line(c, "9 : 16    /    REFRAMED", 112, 885, 2.14, 6, {size: 25, font: "Consolas-Bold", tracking: 100, color: gray});
        return c;
    }

    function product() {
        var c = newComp("03 / Product - tactile details", 7);
        shot(c, clip.hand, "Macro | turn the focus ring", 0, 3.27, 0.57, 154, [1104, 552]);
        shot(c, clip.detail, "Alternate macro | crop for detail", 3.27, 4.75, 2.62, 194, [1100, 583]);
        shot(c, clip.product, "Product finish | rotating pedestal", 4.75, 7, 4.12, 199, [965, 545]);
        cover(c, "Product type backplate", ink, [[0, 0], [710, 0], [851, 1080], [0, 1080]], 0, 4.75, 83);
        lede(c, "03", "PRODUCT EDITING", 109, 203, 0.15, 4.75);
        text(c, "DETAIL", {size: 193, fit: 568, x: 107, y: 486, start: 0.38, end: 4.75, enter: 0.48});
        text(c, "IN FOCUS", {size: 146, fit: 595, x: 110, y: 627, start: 0.61, end: 4.75, enter: 0.51, color: sage});
        var leader = vector(c, "Macro detail callout", 1.64, 3.27);
        path(leader, "Leader", [[1214, 604], [1301, 297], [1729, 297]], white, 2.6, false, 1.67);
        ellipse(leader, "Registration point", [1214, 604], [13, 13], sage);
        fade(leader, 1.64, 1.94);
        line(c, "FOCUS RING", 1730, 275, 1.86, 3.27, {size: 26, align: "right", font: "Consolas-Bold", tracking: 80});
        var edge = vector(c, "Product finish rule", 5.01, 7);
        path(edge, "Underline", [[111, 965], [518, 965]], sage, 4, false, 5.02);
        line(c, "SHOW THE FINISH", 110, 938, 4.93, 7, {size: 38, font: "Arial-BoldMT", tracking: 35});
        return c;
    }

    function podcast() {
        var c = newComp("04 / Podcast - studio B-roll and sound design", 7);
        var mic = importFile(assets + "/podcast-mic.mp4", sourceBin);
        var mixer = importFile(assets + "/podcast-mixer.mp4", sourceBin);
        media(c, mic, "New studio B-roll | microphone dolly", 0, 4, 0, 150, [960, 540]);
        media(c, mixer, "New studio B-roll | moving faders", 4, 7, 0, 150, [960, 540]);
        lede(c, "04", "MULTICAM + SOUND", 110, 181, 0.22, 4);
        text(c, "PODCAST", {size: 199, fit: 708, x: 107, y: 470, start: 0.36, end: 4, enter: 0.58, dy: 70});
        text(c, "EDITING", {size: 151, fit: 580, x: 108, y: 618, start: 0.61, end: 4, enter: 0.57, dy: 62, color: sage});
        line(c, "Clean audio. Sharper pacing.", 113, 719, 0.93, 4, {size: 39});
        var ruler = vector(c, "Mix waveform ticks", 1.06, 4);
        for (var i = 0; i < 25; i++) {
            var x = 115 + 16 * i;
            var amplitude = 8 + 56 * Math.pow(Math.abs(Math.sin(i * 0.68) * Math.sin(i * 0.235)), 0.95);
            path(ruler, "Waveform tick " + (i + 1), [[x, 807 + amplitude * 0.5], [x, 807 - amplitude * 0.5]], i % 4 === 0 ? white : sage, 3.2, false, 1.10 + 0.026 * i);
        }
        fade(ruler, 1.06, 1.32, 82);
        var mixPanel = vector(c, "Mixer detail caption plate", 4.12, 7);
        box(mixPanel, "Caption plate", [356, 838], [535, 181], ink, 4);
        box(mixPanel, "Sage side rule", [88, 838], [5, 181], sage, 0);
        slide(mixPanel, 4.12, [0, 0], -38, 38, 0.46, 88);
        line(c, "THE AUDIO MIX", 127, 835, 4.29, 7, {size: 44, dx: -31, dy: 24});
        line(c, "LEVELS  /  EQ  /  EFFECTS", 129, 887, 4.46, 7, {size: 25, font: "Consolas-Bold", tracking: 65, color: sage});
        splice(c, 4, "swipe", -1, true);
        return c;
    }

    function readTrack() {
        var f = new File(assets + "/lens-track.json");
        if (!f.open("r")) throw new Error("No tracking data");
        var raw = f.read(); f.close();
        if (!/^\s*\[[\[\]\d,\.\s-]+\]\s*$/.test(raw)) throw new Error("Malformed tracking data");
        return eval(raw);
    }
    function motion() {
        var c = newComp("05 / Motion and VFX - tracked lens", 8);
        var first = 0.46, cut = 5.83, zoom = 154;
        shot(c, clip.orbit, "Tracked lens plate", 0, cut, first, zoom, [960, 540]);
        var tracking = readTrack();
        var anchor = span(c.layers.addNull(), 0, cut);
        anchor.name = "Lens track | frame-by-frame optical flow";
        var times = [], values = [];
        for (var f = 0; f < Math.round(cut * fps); f++) {
            var p = tracking[Math.round(first * fps) + f];
            times.push(f / fps);
            values.push([960 + (p[0] - 640) * zoom / 100, 540 + (p[1] - 360) * zoom / 100]);
        }
        pos(anchor).setValuesAtTimes(times, values);
        var localOrigin = transform(anchor, "ADBE Anchor Point").value;
        var marks = vector(c, "Tracked lens graphics | parented to solved track", 0.70, cut);
        ellipse(marks, "Wide ring", [0, 0], [488, 488], white, 1.5);
        ellipse(marks, "Near ring", [0, 0], [445, 445], sage, 3.2);
        path(marks, "Tracking leader", [[198, -100], [316, -221], [615, -221]], white, 2.5, false, 0.70);
        ellipse(marks, "Track mark", [198, -100], [13, 13], sage);
        marks.parent = anchor;
        pos(marks).setValue(localOrigin);
        fade(marks, 0.70, 1.15, 83);
        var annotation = line(c, "OBJECT TRACKED", 0, 0, 0.89, cut, {size: 26, font: "Consolas-Bold", tracking: 75, enter: 0.27});
        annotation.parent = anchor;
        ease(pos(annotation), 0.89, [localOrigin[0] + 317, localOrigin[1] - 221]);
        ease(pos(annotation), 1.10, [localOrigin[0] + 317, localOrigin[1] - 239]);
        ease(pos(annotation), 1.16, [localOrigin[0] + 317, localOrigin[1] - 238]);
        lede(c, "05", "MOTION & VFX", 111, 182, 0.18, cut);
        text(c, "BUILT INTO", {size: 135, fit: 602, x: 109, y: 813, start: 1.47, end: cut, enter: 0.49});
        text(c, "THE SHOT", {size: 120, fit: 605, x: 109, y: 924, start: 1.69, end: cut, enter: 0.53, color: sage});

        shot(c, clip.soft, "Focus plate | aperture match", cut, 8, 1.72, 185, [998, 540]);
        var frameGuide = vector(c, "Aperture transition geometry", 6.00, 8);
        path(frameGuide, "Upper left", [[420, 432], [420, 305], [568, 305]], sage, 4, false, 6.08);
        path(frameGuide, "Lower right", [[1347, 674], [1347, 804], [1220, 804]], sage, 4, false, 6.08);
        return c;
    }

    function closing() {
        var c = newComp("06 / Edicut - brand and end card", 4);
        texture(c);
        var l = logo(c, [960, 409], 363, 0.15, 4);
        var logoScale = scale(l).value[0];
        ease(scale(l), 0.15, [logoScale * .86, logoScale * .86]);
        ease(scale(l), 0.53, [logoScale * 1.054, logoScale * 1.054]);
        ease(scale(l), 0.79, [logoScale, logoScale]);
        slide(l, 0.15, [960, 409], 0, 85, 0.66);
        line(c, "Send us your next brief.", 960, 642, 0.55, 4, {size: 65, align: "center"});
        line(c, "EDICUT.COM", 960, 754, 0.76, 4, {size: 33, align: "center", font: "Consolas-Bold", tracking: 165, color: sage});
        return c;
    }

    function splice(c, at, style, direction, narrow) {
        var start = at - (narrow ? 4 : 6) / fps;
        var end = at + (narrow ? 5 : 8) / fps;
        var deepSage = [0.14, 0.22, 0.20];
        var layer;
        if (style === "swipe") {
            layer = vector(c, "Sage diagonal whip / " + at + "s", start, end);
            var offset = direction > 0 ? 0 : 1700;
            path(layer, "Traveling slate", [[-390, -90], [2110, -90], [2330, 1170], [-170, 1170]], ink, 0, true);
            path(layer, "Sage trim", [[150 + offset,-90],[300 + offset,-90],[520 + offset,1170],[370 + offset,1170]], deepSage, 0, true);
            path(layer, "Sage ribbon", [[204 + offset,-90],[241 + offset,-90],[461 + offset,1170],[424 + offset,1170]], sage, 0, true);
            path(layer, "Edge gleam", [[256 + offset,-90],[264 + offset,-90],[484 + offset,1170],[476 + offset,1170]], white, 0, true);
            layer.motionBlur = true;
            ease(pos(layer), start, [-2350 * direction, 0], 63);
            ease(pos(layer), at, [0, 0], 21);
            ease(pos(layer), end, [2450 * direction, 0], 65);
            return;
        }
        for (var i = 0; i < 2; i++) {
            var phase = i === 0 ? direction : -direction;
            layer = vector(c, style + " blade " + (i + 1) + " / " + at + "s", start, end);
            if (style === "Shutter") {
                var slab = i === 0 ? [[-20,-80],[1062,-80],[858,1180],[-20,1180]] : [[1058,-80],[1970,-80],[1970,1180],[854,1180]];
                path(layer, "Shutter panel", slab, i === 0 ? ink : deepSage, 0, true);
                path(layer, "Sage shutter seam", i === 0 ? [[1060,-80],[856,1180]] : [[1068,-80],[864,1180]], i === 0 ? sage : white, i === 0 ? 10 : 2);
                ease(pos(layer), start, [0, 1380 * phase], 61);
                ease(pos(layer), at, [0, 0], 20);
                ease(pos(layer), end, [0, -1450 * phase], 62);
            } else {
                var card = i === 0 ? [[-80,-50],[2000,-50],[2000,565],[-80,500]] : [[-80,495],[2000,560],[2000,1140],[-80,1140]];
                path(layer, "End card slate", card, i === 0 ? deepSage : ink, 0, true);
                path(layer, "Fold edge", i === 0 ? [[-80,505],[2000,570]] : [[-80,495],[2000,560]], i === 0 ? sage : white, i === 0 ? 10 : 2);
                ease(pos(layer), start, [2300 * phase, 0], 65);
                ease(pos(layer), at, [0, 0], 24);
                ease(pos(layer), end, [-2400 * phase, 0], 66);
            }
            layer.motionBlur = true;
        }
    }

    function settle(layer, offset, direction) {
        if (!direction) return;
        layer.motionBlur = true;
        ease(pos(layer), offset, [960 + 44 * direction, 550], 49);
        ease(pos(layer), offset + .29, [960 - 20 * direction, 537], 53);
        ease(pos(layer), offset + .60, [960, 540], 66);
        ease(scale(layer), offset, [112, 112], 48);
        ease(scale(layer), offset + .29, [105, 105], 47);
        ease(scale(layer), offset + .60, [100, 100], 62);
    }

    function audioLayer(c, fileName, name, level, start) {
        var item = importFile(assets + "/" + fileName + ".wav", audioBin);
        var end = Math.min(c.duration, frame(start) + item.duration);
        var l = span(c.layers.add(item), start, end);
        l.name = name;
        l.property("ADBE Audio Group").property("ADBE Audio Levels").setValue([level, level]);
        l.moveToEnd();
    }

    try {
        app.beginSuppressDialogs();
        status("BUILDING");
        app.newProject();
        project = app.project;
        sourceBin = project.items.addFolder("01 - Used Flow shots and new studio B-roll");
        matteBin = project.items.addFolder("02 - Foreground matte passes");
        sceneBin = project.items.addFolder("03 - Editable chapter compositions");
        audioBin = project.items.addFolder("04 - Instrumental and swooshes");
        artBin = project.items.addFolder("05 - Edicut branding");
        stage = "opening"; var open = opening();
        stage = "youtube"; var youtubeScene = youtube();
        stage = "short form"; var shortScene = shortform();
        stage = "product"; var prod = product();
        stage = "podcast"; var pod = podcast();
        stage = "motion"; var vfx = motion();
        stage = "brand"; var end = closing();
        stage = "master";
        var master = newComp("EDICUT - ONE SHOOT, FIVE CUTS | MASTER", 42);
        master.parentFolder = project.rootFolder;
        var edit = [[0, open, 0], [4, youtubeScene, 1], [10, shortScene, -1], [16, prod, 1], [23, pod, -1], [30, vfx, 1], [38, end, 0]];
        for (var n = 0; n < edit.length; n++) {
            var offset = edit[n][0];
            var scene = edit[n][1];
            var part = span(master.layers.add(scene), offset, offset + scene.duration);
            settle(part, offset, edit[n][2]);
            master.markerProperty.setValueAtTime(offset, new MarkerValue(scene.name));
        }
        splice(master, 10, "Shutter", -1);
        splice(master, 16, "swipe", 1);
        splice(master, 23, "Shutter", 1);
        splice(master, 30, "swipe", -1);
        splice(master, 38, "End card fold", 1);
        audioLayer(master, "instrumental-bed", "MUSIC | Instrumental score", 1.2, 0);
        var cues = [[4, "swoosh-rise", .25, -7], [10, "swoosh-fold", .21, -6], [16, "swoosh-rise", .25, -6],
            [23, "swoosh-fold", .21, -7], [27, "swoosh-glide", .29, -11], [30, "swoosh-glide", .29, -6], [38, "swoosh-fold", .21, -8]];
        for (var k = 0; k < cues.length; k++) {
            var cue = cues[k];
            audioLayer(master, cue[1], "SWOOSH | " + cue[0] + " seconds", cue[3], cue[0] - cue[2]);
        }
        master.openInViewer();
        master.time = 1.67;
        stage = "render queue";
        var rq = project.renderQueue.items.add(master);
        rq.applyTemplate("Best Settings");
        var module = rq.outputModule(1);
        module.applyTemplate("H.264 - Match Render Settings - 15 Mbps");
        module = rq.outputModule(1);
        module.file = new File(here.fsName + "/Edicut - One Shoot, Five Cuts - v2 - AE render.mp4");
        stage = "save project";
        project.save(new File(here.fsName + "/Edicut - One Shoot, Five Cuts - v2.aep"));
        status("PROJECT_READY\nOutput: " + module.file.fsName + "\nPicture sources: " + sourceBin.numItems + "\nAudio assets: " + audioBin.numItems);
        app.endSuppressDialogs(false);
    } catch (e) {
        status("ERROR [" + stage + "] line " + e.line + ": " + e.toString());
        app.endSuppressDialogs(false);
    }
})();
