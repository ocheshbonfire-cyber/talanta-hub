const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');

// Initialize express app
const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'talanta-hub-secret-key-2024';

// ============ DATABASE SETUP ============
const { Low, JSONFile } = require('lowdb');
const adapter = new JSONFile(path.join(__dirname, 'db.json'));
const db = new Low(adapter);

// Initialize database
async function initDb() {
    await db.read();
    db.data ||= {
        users: [],
        content: [],
        follows: [],
        likes: [],
        comments: []
    };
    
    // Add demo data if empty
    if (db.data.users.length === 0) {
        const salt = await bcrypt.genSalt(10);
        
        db.data.users = [
            {
                id: '1',
                name: 'Admin User',
                email: 'admin@talantahub.com',
                password: await bcrypt.hash('admin123', salt),
                avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=200&h=200&fit=crop',
                bio: 'Platform administrator and creative enthusiast.',
                role: 'admin',
                createdAt: new Date().toISOString()
            },
            {
                id: '2',
                name: 'Alex Chen',
                email: 'alex@talantahub.com',
                password: await bcrypt.hash('password123', salt),
                avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&h=200&fit=crop',
                bio: 'Digital artist creating immersive fantasy worlds.',
                role: 'creator',
                createdAt: new Date().toISOString()
            },
            {
                id: '3',
                name: 'Sarah Johnson',
                email: 'sarah@talantahub.com',
                password: await bcrypt.hash('password123', salt),
                avatar: 'https://images.unsplash.com/photo-1494790108755-2616b612b786?w=200&h=200&fit=crop',
                bio: 'Musician and composer. Creating unique blends of traditional and modern sounds.',
                role: 'creator',
                createdAt: new Date().toISOString()
            }
        ];
        
        db.data.content = [
            {
                id: '101',
                title: 'Sunset Dreams - Digital Painting',
                description: 'A stunning digital painting of a fantasy sunset landscape',
                mediaUrl: 'https://images.unsplash.com/photo-1579546929662-711aa81148cf?w=400&h=200&fit=crop',
                mediaType: 'image',
                category: 'art',
                tags: ['digital', 'fantasy', 'sunset'],
                authorId: '2',
                likesCount: 0,
                commentsCount: 0,
                shares: 45,
                views: 1200,
                createdAt: new Date(Date.now() - 86400000).toISOString()
            },
            {
                id: '102',
                title: 'Midnight Violin Improvisation',
                description: 'A soulful violin piece recorded late at night',
                mediaUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400&h=200&fit=crop',
                mediaType: 'video',
                category: 'music',
                tags: ['violin', 'classical', 'improvisation'],
                authorId: '3',
                likesCount: 0,
                commentsCount: 0,
                shares: 78,
                views: 3400,
                createdAt: new Date(Date.now() - 172800000).toISOString()
            },
            {
                id: '103',
                title: 'Urban Photography Collection',
                description: 'A series of street photography capturing city life',
                mediaUrl: 'https://images.unsplash.com/photo-1494790108755-2616b612b786?w=400&h=200&fit=crop',
                mediaType: 'image',
                category: 'photography',
                tags: ['urban', 'street', 'photography'],
                authorId: '1',
                likesCount: 0,
                commentsCount: 0,
                shares: 23,
                views: 890,
                createdAt: new Date(Date.now() - 259200000).toISOString()
            }
        ];
        
        await db.write();
    }
    
    await db.write();
}

// ============ MIDDLEWARE ============
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads')));

// Create uploads directory
const uploadDir = path.join(__dirname, 'public/uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        cb(null, uuidv4() + ext);
    }
});

const upload = multer({ 
    storage,
    limits: { fileSize: 100 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/mpeg'];
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type'), false);
        }
    }
});

// ============ AUTH MIDDLEWARE ============
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    if (!token) {
        return res.status(401).json({ error: 'Access denied. No token provided.' });
    }
    
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        return res.status(403).json({ error: 'Invalid or expired token.' });
    }
};

// ============ HELPER FUNCTIONS ============
async function getUserWithStats(userId) {
    await db.read();
    const user = db.data.users.find(u => u.id === userId);
    if (!user) return null;
    
    const contentCount = db.data.content.filter(c => c.authorId === userId).length;
    const followersCount = db.data.follows.filter(f => f.followingId === userId).length;
    const followingCount = db.data.follows.filter(f => f.followerId === userId).length;
    
    return {
        ...user,
        password: undefined,
        stats: { contentCount, followersCount, followingCount }
    };
}

async function getContentWithDetails(contentItem) {
    await db.read();
    const author = await getUserWithStats(contentItem.authorId);
    const likes = db.data.likes.filter(l => l.contentId === contentItem.id);
    const commentsList = db.data.comments
        .filter(c => c.contentId === contentItem.id)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    const commentsWithAuthors = await Promise.all(commentsList.map(async comment => {
        const commentAuthor = await getUserWithStats(comment.authorId);
        return {
            ...comment,
            author: commentAuthor ? { id: commentAuthor.id, name: commentAuthor.name, avatar: commentAuthor.avatar } : null
        };
    }));
    
    return {
        ...contentItem,
        author: author ? { id: author.id, name: author.name, avatar: author.avatar, bio: author.bio } : null,
        likesCount: likes.length,
        commentsCount: commentsList.length,
        likes: likes.map(l => l.userId),
        comments: commentsWithAuthors
    };
}

// ============ AUTH ROUTES ============
app.post('/api/auth/register', async (req, res) => {
    try {
        await db.read();
        const { name, email, password, bio } = req.body;
        
        if (!name || !email || !password) {
            return res.status(400).json({ error: 'All fields are required' });
        }
        
        const existingUser = db.data.users.find(u => u.email === email);
        if (existingUser) {
            return res.status(400).json({ error: 'Email already registered' });
        }
        
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);
        
        const newUser = {
            id: uuidv4(),
            name,
            email,
            password: hashedPassword,
            avatar: 'https://via.placeholder.com/200',
            bio: bio || 'New to Talanta Hub!',
            role: 'user',
            createdAt: new Date().toISOString()
        };
        
        db.data.users.push(newUser);
        await db.write();
        
        const token = jwt.sign({ id: newUser.id, email: newUser.email }, JWT_SECRET, { expiresIn: '7d' });
        const { password: _, ...userWithoutPassword } = newUser;
        
        res.status(201).json({ token, user: userWithoutPassword });
    } catch (error) {
        console.error('Register error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        await db.read();
        const { email, password } = req.body;
        
        const user = db.data.users.find(u => u.email === email);
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        const validPassword = await bcrypt.compare(password, user.password);
        if (!validPassword) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
        const userWithStats = await getUserWithStats(user.id);
        
        res.json({ token, user: userWithStats });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
    try {
        await db.read();
        const user = await getUserWithStats(req.user.id);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json({ user });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// ============ CONTENT ROUTES ============
app.get('/api/content', async (req, res) => {
    try {
        await db.read();
        const { limit = 20, offset = 0 } = req.query;
        
        const contentWithDetails = await Promise.all(
            db.data.content.slice(parseInt(offset), parseInt(offset) + parseInt(limit))
                .map(c => getContentWithDetails(c))
        );
        
        res.json({ content: contentWithDetails, total: db.data.content.length });
    } catch (error) {
        console.error('Get content error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/content/:id', async (req, res) => {
    try {
        await db.read();
        const contentItem = db.data.content.find(c => c.id === req.params.id);
        if (!contentItem) {
            return res.status(404).json({ error: 'Content not found' });
        }
        
        contentItem.views = (contentItem.views || 0) + 1;
        await db.write();
        
        const detailedContent = await getContentWithDetails(contentItem);
        res.json(detailedContent);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/content', authenticateToken, upload.single('media'), async (req, res) => {
    try {
        await db.read();
        const { title, description, category, tags } = req.body;
        
        if (!title || !description) {
            return res.status(400).json({ error: 'Title and description are required' });
        }
        
        if (!req.file) {
            return res.status(400).json({ error: 'Media file is required' });
        }
        
        const mediaUrl = `/uploads/${req.file.filename}`;
        const mediaType = req.file.mimetype.startsWith('image/') ? 'image' : 'video';
        
        const newContent = {
            id: uuidv4(),
            title,
            description,
            mediaUrl,
            mediaType,
            category: category || 'other',
            tags: tags ? tags.split(',').map(t => t.trim()) : [],
            authorId: req.user.id,
            likesCount: 0,
            commentsCount: 0,
            shares: 0,
            views: 0,
            createdAt: new Date().toISOString()
        };
        
        db.data.content.unshift(newContent);
        await db.write();
        
        const detailedContent = await getContentWithDetails(newContent);
        res.status(201).json(detailedContent);
    } catch (error) {
        console.error('Upload error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/content/:id/like', authenticateToken, async (req, res) => {
    try {
        await db.read();
        const contentId = req.params.id;
        const userId = req.user.id;
        
        const existingLike = db.data.likes.find(l => l.contentId === contentId && l.userId === userId);
        
        if (existingLike) {
            db.data.likes = db.data.likes.filter(l => l.id !== existingLike.id);
            await db.write();
            res.json({ liked: false });
        } else {
            const newLike = { id: uuidv4(), userId, contentId };
            db.data.likes.push(newLike);
            await db.write();
            res.json({ liked: true });
        }
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/content/:id/comments', authenticateToken, async (req, res) => {
    try {
        await db.read();
        const contentId = req.params.id;
        const { text } = req.body;
        
        if (!text || text.trim() === '') {
            return res.status(400).json({ error: 'Comment text is required' });
        }
        
        const contentItem = db.data.content.find(c => c.id === contentId);
        if (!contentItem) {
            return res.status(404).json({ error: 'Content not found' });
        }
        
        const newComment = {
            id: uuidv4(),
            contentId,
            authorId: req.user.id,
            text: text.trim(),
            createdAt: new Date().toISOString()
        };
        
        db.data.comments.push(newComment);
        contentItem.commentsCount = (contentItem.commentsCount || 0) + 1;
        await db.write();
        
        const author = await getUserWithStats(req.user.id);
        const commentWithAuthor = {
            ...newComment,
            author: author ? { id: author.id, name: author.name, avatar: author.avatar } : null
        };
        
        res.status(201).json(commentWithAuthor);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/content/:id/comments', async (req, res) => {
    try {
        await db.read();
        const comments = db.data.comments
            .filter(c => c.contentId === req.params.id)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        
        const commentsWithAuthors = await Promise.all(comments.map(async comment => {
            const author = await getUserWithStats(comment.authorId);
            return {
                ...comment,
                author: author ? { id: author.id, name: author.name, avatar: author.avatar } : null
            };
        }));
        
        res.json(commentsWithAuthors);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/users', async (req, res) => {
    try {
        await db.read();
        const users = await Promise.all(
            db.data.users.map(u => getUserWithStats(u.id))
        );
        res.json({ users });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/users/:id', async (req, res) => {
    try {
        await db.read();
        const user = await getUserWithStats(req.params.id);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        const userContent = await Promise.all(
            db.data.content.filter(c => c.authorId === user.id).map(c => getContentWithDetails(c))
        );
        
        res.json({ user, content: userContent });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.put('/api/users/profile', authenticateToken, upload.single('avatar'), async (req, res) => {
    try {
        await db.read();
        const userIndex = db.data.users.findIndex(u => u.id === req.user.id);
        if (userIndex === -1) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        const { name, bio } = req.body;
        if (name) db.data.users[userIndex].name = name;
        if (bio) db.data.users[userIndex].bio = bio;
        if (req.file) {
            db.data.users[userIndex].avatar = `/uploads/${req.file.filename}`;
        }
        
        await db.write();
        const updatedUser = await getUserWithStats(req.user.id);
        res.json(updatedUser);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/stats', async (req, res) => {
    try {
        await db.read();
        const totalUsers = db.data.users.length;
        const totalContent = db.data.content.length;
        const totalLikes = db.data.likes.length;
        
        res.json({ totalUsers, totalContent, totalLikes });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Serve frontend for all other routes
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ============ START SERVER ============
async function startServer() {
    await initDb();
    app.listen(PORT, () => {
        console.log(`🚀 Talanta Hub Backend running on http://localhost:${PORT}`);
        console.log(`📁 Uploads directory: ${uploadDir}`);
        console.log(`📦 Database file: ${path.join(__dirname, 'db.json')}`);
        console.log(`\n🔑 Test Accounts:`);
        console.log(`   Admin: admin@talantahub.com / admin123`);
        console.log(`   Alex: alex@talantahub.com / password123`);
        console.log(`   Sarah: sarah@talantahub.com / password123`);
    });
}

startServer().catch(console.error);