const fs = require('fs');
const path = require('path');

const files = [
    path.join(__dirname, '..', 'src', 'components', 'layout', 'Header.tsx'),
    path.join(__dirname, '..', 'src', 'components', 'layout', 'Sidebar.tsx'),
    path.join(__dirname, '..', 'src', 'components', 'layout', 'MainLayout.tsx')
];

for (const file of files) {
    if (fs.existsSync(file)) {
        let content = fs.readFileSync(file, 'utf8');
        content = content.replace(/\s*dark:[a-zA-Z0-9\-\/]+/g, '');
        fs.writeFileSync(file, content, 'utf8');
        console.log(`Replaced dark classes in ${file}`);
    } else {
        console.log(`File not found: ${file}`);
    }
}
