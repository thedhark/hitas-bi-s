const fs = require('fs');
const path = require('path');

function walkDir(dir, callback) {
    fs.readdirSync(dir).forEach(f => {
        let dirPath = path.join(dir, f);
        let isDirectory = fs.statSync(dirPath).isDirectory();
        isDirectory ? walkDir(dirPath, callback) : callback(path.join(dir, f));
    });
}

walkDir(path.join(__dirname, '..', 'src'), function (filePath) {
    if (filePath.endsWith('.tsx') || filePath.endsWith('.ts')) {
        let content = fs.readFileSync(filePath, 'utf8');
        // Check if there's any dark: class
        if (/dark:[a-zA-Z0-9\-\/]+/.test(content)) {
            let newContent = content.replace(/\s*dark:[a-zA-Z0-9\-\/]+/g, '');
            fs.writeFileSync(filePath, newContent, 'utf8');
            console.log(`Cleaned dark theme from: ${filePath}`);
        }
    }
});
