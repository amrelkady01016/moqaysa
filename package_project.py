"""Create a portable submission archive without seller data or contact details."""
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED

def package():
    root=Path(__file__).resolve().parent
    output=root/"web/dar.zip"
    draft=output.with_suffix(".tmp")
    files=[*root.glob("*.py"),root/"README.md",root/"requirements.txt",root/"requirements-training.txt",root/"schema.sql",root/"vercel.json",root/".python-version"]
    for folder in ("data","model","web"):
        files.extend(p for p in (root/folder).iterdir() if p.is_file() and p.suffix not in (".zip",".tmp"))
    with ZipFile(draft,"w",ZIP_DEFLATED) as archive:
        for file in files:
            archive.write(file,"dar/"+str(file.relative_to(root)))
    draft.replace(output)
if __name__=="__main__":package()
