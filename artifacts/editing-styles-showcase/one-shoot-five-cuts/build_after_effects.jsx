(function () {
var root = "E:/development/Edicut/artifacts/editing-styles-showcase/one-shoot-five-cuts";
var source = "E:/development/Edicut/artifacts/edicut-five-reasons-reel/sources";
var log = new File(root + "/after-effects-status.txt");
function status(message) { log.open("w"); log.write(message); log.close(); }
try {
    app.beginUndoGroup("Edicut showcase");
    app.newProject();
    var project = app.project;
    var comp = project.items.addComp("EDICUT • ONE SHOOT FIVE CUTS", 1920, 1080, 1, 42, 30);
    comp.bgColor = [0.035, 0.035, 0.045];
    var audio = project.importFile(new ImportOptions(new File(root + "/audio/42-second-guide-mix.wav")));
    comp.layers.add(audio);
    var segments = [
        [1,0,4,"ONE SHOOT", "FIVE WAYS TO CUT IT"],
        [3,4,10,"THE REVEAL", "YOUTUBE EDITING"],
        [1,10,16,"WATCH CLOSE", "SHORT-FORM EDITING"],
        [4,16,23,"THE DETAILS", "PRODUCT EDITING"],
        [5,23,30,"THE MOMENT", "PODCAST EDITING"],
        [4,30,38,"IN MOTION", "MOTION & VFX"],
        [7,38,42,"EDICUT", "YOUR NEXT BRIEF"]
    ];
    for (var i=0; i<segments.length; i++) {
        var s=segments[i];
        var num=("0"+s[0]).slice(-2);
        var file=project.importFile(new ImportOptions(new File(source+"/adrian-"+num+".mp4")));
        var background=comp.layers.addSolid([0.035,0.035,0.045],"Background "+i,1920,1080,1);
        background.startTime=s[1]; background.inPoint=s[1]; background.outPoint=s[2];
        var base=comp.layers.add(file);
        base.startTime=s[1]-.2; base.inPoint=s[1]; base.outPoint=s[2];
        base.property("ADBE Transform Group").property("ADBE Position").setValue([1390,540]);
        base.property("ADBE Transform Group").property("ADBE Scale").setValue([90,90]);
        var title=comp.layers.addText(s[3]);
        title.startTime=s[1];title.inPoint=s[1];title.outPoint=s[2];
        var td=title.property("ADBE Text Properties").property("ADBE Text Document").value;
        td.font="Arial-BoldMT"; td.fontSize=118; td.fillColor=[0.96,0.95,0.93]; td.applyFill=true;
        title.property("ADBE Text Properties").property("ADBE Text Document").setValue(td);
        var tp=title.property("ADBE Transform Group").property("ADBE Position");
        tp.setValueAtTime(s[1],[55,478]);tp.setValueAtTime(s[1]+.6,[128,478]);
        var foreground=comp.layers.add(file);
        foreground.name="Foreground matte — "+i; foreground.startTime=s[1]-.2;
        foreground.inPoint=s[1];foreground.outPoint=s[2];
        foreground.property("ADBE Transform Group").property("ADBE Position").setValue([1390,540]);
        foreground.property("ADBE Transform Group").property("ADBE Scale").setValue([90,90]);
        var mask=foreground.property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
        var shape=new Shape();shape.vertices=[[140,0],[570,0],[710,400],[710,1280],[25,1280],[25,390]];
        shape.closed=true;mask.property("ADBE Mask Shape").setValue(shape);
        mask.property("ADBE Mask Feather").setValue([18,18]);
        var subtitle=comp.layers.addText(s[4]);
        subtitle.startTime=s[1];subtitle.inPoint=s[1];subtitle.outPoint=s[2];
        var sd=subtitle.property("ADBE Text Properties").property("ADBE Text Document").value;
        sd.font="Arial-BoldMT";sd.fontSize=34;sd.fillColor=[0.93,0.19,0.24];sd.applyFill=true;
        subtitle.property("ADBE Text Properties").property("ADBE Text Document").setValue(sd);
        subtitle.property("ADBE Transform Group").property("ADBE Position").setValue([130,570]);
    }
    var dest=new File(root+"/edicut-showcase-first-cut.aep");
    project.save(dest);
    var rq=project.renderQueue.items.add(comp);
    rq.outputModule(1).file=new File(root+"/edicut-showcase-first-cut.avi");
    project.save(dest);
    app.endUndoGroup();
    status("PROJECT_READY");
} catch(e) { status("ERROR: "+e.toString()+" line "+e.line); }
})();
