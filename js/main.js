// Hamburger Menu Functionality
document.addEventListener('DOMContentLoaded', () => {
    const hamburgerMenu = document.getElementById('hamburgerMenu');
    const slideMenu = document.getElementById('slideMenu');
    const menuOverlay = document.getElementById('menuOverlay');
    const closeMenu = document.getElementById('closeMenu');
    const menuLinks = document.querySelectorAll('.menu-link');

    function openMenu() {
        hamburgerMenu.classList.add('active');
        slideMenu.classList.add('active');
        menuOverlay.classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    function closeMenuFunc() {
        hamburgerMenu.classList.remove('active');
        slideMenu.classList.remove('active');
        menuOverlay.classList.remove('active');
        document.body.style.overflow = '';
    }

    hamburgerMenu?.addEventListener('click', openMenu);
    closeMenu?.addEventListener('click', closeMenuFunc);
    menuOverlay?.addEventListener('click', closeMenuFunc);

    // Close menu when clicking a link
    menuLinks.forEach(link => {
        link.addEventListener('click', closeMenuFunc);
    });
});

// Delete post and media (if in user's folder)
async function deletePostSupabase(postId, mediaUrl) {
    try {
        if (!sbClient) {
            alert('Could not delete post: System not initialized.');
            return false;
        }
        
        debugLog('Attempting to delete post:', postId);
        
        // Delete DB row (RLS ensures ownership)
        const { error } = await sbClient.from('posts').delete().eq('id', postId);
        if (error) {
            debugError('Database delete error:', error);
            if (error.message.includes('not found') || error.message.includes('no rows')) {
                alert('Post not found or already deleted.');
            } else if (error.message.includes('permission') || error.message.includes('not authorized')) {
                alert('You do not have permission to delete this post.');
            } else {
                alert(`Could not delete post: ${error.message}`);
            }
            return false;
        }
        
        // Optionally delete media if hosted in our bucket and path contains user id folder
        if (mediaUrl && mediaUrl.includes('/storage/v1/object/public/community-media/')) {
            try {
                const key = mediaUrl.split('/community-media/')[1];
                if (key) {
                    debugLog('Deleting media file:', key);
                    const { error: delError } = await sbClient.storage.from('community-media').remove([key]);
                    if (delError) {
                        debugError('Media delete error (non-critical):', delError);
                        // Don't alert - DB row was deleted successfully, media is just a bonus cleanup
                    } else {
                        debugLog('Media file deleted successfully');
                    }
                }
            } catch (mediaErr) {
                debugError('Error deleting media file:', mediaErr);
                // Non-critical - post was already deleted from DB
            }
        }
        
        debugLog('Post deleted successfully');
        return true;
    } catch (e) {
        debugError('Delete failed with exception:', e);
        alert(`Could not delete post: ${e.message || 'Unknown error'}`);
        return false;
    }
}

// Hero background photo carousel (5 curated images for clean, impactful visual rhythm)
function initHeroCarousel() {
    const carousels = document.querySelectorAll('.hero-bg-carousel');
    if (!carousels.length) return;

    const slidesData = [
        { src: 'images/hero/gxo-apollo-hero.png', caption: 'Apollo on the Warehouse Floor' },
        { src: 'images/hero/robot-vegas.jpg', caption: 'Built in Las Vegas' },
        { src: 'images/hero/unitree-running.jpg', caption: 'Machines in Motion' },
        { src: 'images/hero/community.jpg', caption: 'Las Vegas Robotics Community' },
        { src: 'images/hero/lunar-space-elevator.png', caption: 'Vision Vegas 2040' },
    ];

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    carousels.forEach(carousel => {
        const parent = carousel.parentElement || document;
        const captionEl = parent.querySelector('.hero-bg-caption');
        const dotsContainer = parent.querySelector('.hero-carousel-dots');

        const slides = slidesData.map((d, i) => {
            const el = document.createElement('div');
            el.className = 'hero-bg-slide';
            el.style.backgroundImage = `url('${d.src}')`;
            if (i === 0) el.classList.add('active');
            carousel.appendChild(el);
            const pre = new Image();
            pre.src = d.src;
            return el;
        });

        // Create interactive dots if container exists
        let dotEls = [];
        if (dotsContainer) {
            dotsContainer.innerHTML = '';
            dotEls = slidesData.map((d, i) => {
                const dot = document.createElement('button');
                dot.className = i === 0 ? 'hero-dot active' : 'hero-dot';
                dot.setAttribute('aria-label', `Slide ${i + 1}: ${d.caption}`);
                dot.onclick = () => goToSlide(i);
                dotsContainer.appendChild(dot);
                return dot;
            });
        }

        if (captionEl) captionEl.textContent = slidesData[0].caption;

        if (slides.length <= 1 || prefersReduced) return;

        let idx = 0;
        let heroInterval = null;

        const updateActiveState = (newIdx) => {
            slides[idx].classList.remove('active');
            if (dotEls[idx]) dotEls[idx].classList.remove('active');
            idx = newIdx;
            slides[idx].classList.add('active');
            if (dotEls[idx]) dotEls[idx].classList.add('active');

            if (captionEl) {
                captionEl.style.opacity = '0';
                setTimeout(() => {
                    captionEl.textContent = slidesData[idx].caption;
                    captionEl.style.opacity = '1';
                }, 300);
            }
        };

        const rotateHero = () => {
            const nextIdx = (idx + 1) % slides.length;
            updateActiveState(nextIdx);
        };

        const goToSlide = (targetIdx) => {
            if (targetIdx === idx) return;
            stopHeroRotation();
            updateActiveState(targetIdx);
            startHeroRotation();
        };

        const startHeroRotation = () => {
            if (heroInterval || document.hidden) return;
            heroInterval = setInterval(rotateHero, 5500);
        };

        const stopHeroRotation = () => {
            if (!heroInterval) return;
            clearInterval(heroInterval);
            heroInterval = null;
        };

        startHeroRotation();
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                stopHeroRotation();
            } else {
                startHeroRotation();
            }
        });
    });
}

// Quotes Rotation Carousel
function initQuotesRotation() {
    const container = document.getElementById('quotesCarousel');
    if (!container) return;

    const cards = container.querySelectorAll('.quote-card');
    const dots = container.querySelectorAll('.quote-dot');
    const prevBtn = document.getElementById('quotePrevBtn');
    const nextBtn = document.getElementById('quoteNextBtn');
    if (!cards.length) return;

    let currentIndex = 0;
    let rotationTimer = null;
    const intervalMs = 6000;

    function showQuote(index) {
        if (index < 0) index = cards.length - 1;
        if (index >= cards.length) index = 0;

        cards.forEach((card, i) => {
            if (i === index) {
                card.classList.add('active');
            } else {
                card.classList.remove('active');
            }
        });

        dots.forEach((dot, i) => {
            if (i === index) {
                dot.classList.add('active');
            } else {
                dot.classList.remove('active');
            }
        });

        currentIndex = index;
    }

    function nextQuote() {
        showQuote(currentIndex + 1);
    }

    function prevQuote() {
        showQuote(currentIndex - 1);
    }

    function startTimer() {
        stopTimer();
        rotationTimer = setInterval(nextQuote, intervalMs);
    }

    function stopTimer() {
        if (rotationTimer) {
            clearInterval(rotationTimer);
            rotationTimer = null;
        }
    }

    nextBtn?.addEventListener('click', () => {
        nextQuote();
        startTimer();
    });

    prevBtn?.addEventListener('click', () => {
        prevQuote();
        startTimer();
    });

    dots.forEach((dot) => {
        dot.addEventListener('click', () => {
            const index = parseInt(dot.getAttribute('data-index') || '0', 10);
            showQuote(index);
            startTimer();
        });
    });

    // Pause auto-rotation on mouse hover or touch interaction
    container.addEventListener('mouseenter', stopTimer);
    container.addEventListener('mouseleave', startTimer);

    // Keyboard accessibility
    container.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
            nextQuote();
            startTimer();
        } else if (e.key === 'ArrowLeft') {
            prevQuote();
            startTimer();
        }
    });

    startTimer();
}

// Debug mode - disable in production
const DEBUG = false;
const debugLog = (...args) => { if (DEBUG) console.log(...args); };
const debugError = (...args) => { if (DEBUG) console.error(...args); };

// Bulletin Board Functionality
// Bulletin Board functionality
// Supabase client setup
const SUPABASE_URL = 'https://ubanpswucfkdvixityoe.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InViYW5wc3d1Y2ZrZHZpeGl0eW9lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4NDk2MjgsImV4cCI6MjA5NjQyNTYyOH0.KogBL-y8tq5VkAucR6WABmr6D3yLXlx1vNvRJu7FpPY';
let sbClient = null;

async function waitForSbClient(maxAttempts = 50, delayMs = 100) {
    let attempts = 0;
    while (!sbClient && attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, delayMs));
        attempts++;
    }
    return !!sbClient;
}

// Initialize Supabase with error handling - with retries
async function initializeSupabase() {
    debugLog('Initializing Supabase...');
    debugLog('SUPABASE_URL:', SUPABASE_URL);
    debugLog('SUPABASE_ANON_KEY exists?', !!SUPABASE_ANON_KEY && SUPABASE_ANON_KEY.length > 0);
    
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        console.error('✗ Supabase credentials not available');
        return false;
    }
    
    // Try up to 10 times with 200ms delay between attempts (total: 2 seconds)
    for (let attempt = 1; attempt <= 10; attempt++) {
        if (window.supabase && typeof window.supabase.createClient === 'function') {
            try {
                sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
                debugLog('✓ Supabase client initialized successfully on attempt', attempt);
                return true;
            } catch (error) {
                console.error(`✗ Supabase initialization error on attempt ${attempt}:`, error);
                return false;
            }
        }
        
        if (attempt < 10) {
            debugLog(`⚠ Waiting for Supabase library (attempt ${attempt}/10)...`);
            await new Promise(resolve => setTimeout(resolve, 200));
        }
    }
    
    console.error('✗ Supabase library failed to load after 10 attempts');
    return false;
}

document.addEventListener('DOMContentLoaded', async () => {
    debugLog('DOMContentLoaded: Starting initialization...');
    
    // Initialize Supabase
    const supabaseReady = await initializeSupabase();
    
    if (supabaseReady) {
        initAuth();
    } else {
        console.warn('⚠ Supabase not available, some features may not work');
    }
    
    // Initialize hero background carousel
    initHeroCarousel();

    // Initialize rotating quotes carousel on home page
    initQuotesRotation();

    // Site-wide sticky navbar + floating Community Bulletin button
    injectNavbar();
    injectBulletinFab();
    document.body.dataset.lvChromeReady = 'true';

    // Animate stat numbers when they scroll into view
    if (!document.body.classList.contains('lv-editorial-home')) initCountUp();
    
    // Mobile Menu Toggle
    const hamburger = document.getElementById('hamburger');
    const navMenu = document.getElementById('nav-menu');
    
    if (hamburger && navMenu) {
        hamburger.addEventListener('click', () => {
            navMenu.classList.toggle('active');
            
            // Animate hamburger icon
            const spans = hamburger.querySelectorAll('span');
            spans[0].style.transform = navMenu.classList.contains('active') ? 'rotate(45deg) translate(5px, 5px)' : 'none';
            spans[1].style.opacity = navMenu.classList.contains('active') ? '0' : '1';
            spans[2].style.transform = navMenu.classList.contains('active') ? 'rotate(-45deg) translate(7px, -6px)' : 'none';
        });
        
        // Close mobile menu when clicking on a link
        document.querySelectorAll('.nav-link').forEach(link => {
            link.addEventListener('click', () => {
                navMenu.classList.remove('active');
                
                // Reset hamburger icon
                const spans = hamburger.querySelectorAll('span');
                spans.forEach(span => {
                    span.style.transform = 'none';
                    span.style.opacity = '1';
                });
            });
        });
    }
    
    // Dropdown toggle for mobile
    document.querySelectorAll('.dropdown > .nav-link').forEach(dropdownToggle => {
        dropdownToggle.addEventListener('click', (e) => {
            if (window.innerWidth <= 768) {
                e.preventDefault();
                const dropdown = dropdownToggle.parentElement;
                dropdown.classList.toggle('active');
            }
        });
    });
    
    // Smooth scrolling for anchor links (handles '#events', 'index.html#events', etc.)
    function scrollToHashTarget(hash) {
        if (!hash) return;
        const target = document.querySelector(hash);
        if (target) {
            const navbar = document.querySelector('.site-nav') || document.getElementById('navbar');
            const navbarHeight = navbar ? navbar.offsetHeight : 0;
            const targetPosition = target.offsetTop - navbarHeight - 16;
            
            window.scrollTo({
                top: Math.max(0, targetPosition),
                behavior: 'smooth'
            });
        }
    }

    document.querySelectorAll('a[href*="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            const href = this.getAttribute('href');
            if (!href) return;
            
            const hashIndex = href.indexOf('#');
            if (hashIndex === -1) return;
            
            const pathBeforeHash = href.substring(0, hashIndex);
            const hash = href.substring(hashIndex);
            const currentPath = window.location.pathname.split('/').pop() || 'index.html';
            
            if (!pathBeforeHash || pathBeforeHash === currentPath || pathBeforeHash === './' || (currentPath === 'index.html' && pathBeforeHash === 'index.html')) {
                if (hash && hash !== '#') {
                    const target = document.querySelector(hash);
                    if (target) {
                        e.preventDefault();
                        scrollToHashTarget(hash);
                        if (window.history && window.history.pushState) {
                            window.history.pushState(null, null, hash);
                        }
                    }
                }
            }
        });
    });
    
    // On initial page load with hash in URL (e.g., index.html#events)
    if (window.location.hash) {
        setTimeout(() => {
            scrollToHashTarget(window.location.hash);
        }, 300);
    }

    // Navbar scroll effect
    const navbar = document.getElementById('navbar');
    if (navbar) {
        window.addEventListener('scroll', () => {
            const currentScroll = window.pageYOffset;
            
            if (currentScroll > 100) {
                navbar.classList.add('scrolled');
            } else {
                navbar.classList.remove('scrolled');
            }
        });
    }
});

async function initAuth() {
    if (!sbClient) {
        console.error('✗ Cannot initialize auth: sbClient is null');
        return;
    }
    
    try {
        const { data } = await sbClient.auth.getSession();
        debugLog('=== INITIAL SESSION CHECK ===');
        debugLog('Session exists:', !!data.session);
        debugLog('User:', data.session?.user?.email || 'Not signed in');
        debugLog('============================');
        
        updateAuthUI(data.session?.user || null);
        
        sbClient.auth.onAuthStateChange((event, session) => {
            debugLog('=== AUTH STATE CHANGED ===');
            debugLog('Event:', event);
            debugLog('Session exists:', !!session);
            debugLog('User:', session?.user?.email || 'Not signed in');
            debugLog('========================');
            
            updateAuthUI(session?.user || null);
            if (document.getElementById('bulletinPosts')) {
                renderPostsFromSupabase();
            }
        });
    } catch (error) {
        console.error('✗ Auth initialization error:', error);
    }
}

function updateAuthUI(user) {
    const signedOut = document.getElementById('authSignedOut');
    const signedIn = document.getElementById('authSignedIn');
    const emailEl = document.getElementById('authUserEmail');
    if (!signedOut || !signedIn) return;
    
    debugLog('>>> Updating UI for user:', user?.email || 'No user');
    
    if (user) {
        signedOut.style.display = 'none';
        signedIn.style.display = 'flex';
        if (emailEl) emailEl.textContent = user.email || 'Signed in';
        debugLog('>>> UI updated: Sign-in controls HIDDEN, user controls VISIBLE');
    } else {
        signedOut.style.display = '';
        signedIn.style.display = 'none';
        debugLog('>>> UI updated: Sign-in controls VISIBLE, user controls HIDDEN');
    }
}

function showSignInModal() {
    let modal = document.getElementById('signInModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'signInModal';
        modal.className = 'post-modal';
        modal.innerHTML = `
            <div class="modal-content" style="max-width: 450px;">
                <button class="modal-close" data-role="close-signin-modal">&times;</button>
                <div style="padding: 1.5rem;">
                    <h2 style="color: #a8e6a1; margin-bottom: 0.5rem; text-align: center;">Sign In</h2>
                    <p style="color: #e2e8f0; margin-bottom: 1.5rem; text-align: center; font-size: 0.95rem;">Enter your email and password</p>
                    
                    <div style="margin-bottom: 1rem;">
                        <input type="email" id="modalAuthEmail" placeholder="Email address" 
                            style="width: 100%; padding: 0.75rem; border-radius: 8px; border: 2px solid #e2e8f0; background: white; font-size: 1rem; margin-bottom: 0.75rem;">
                        <input type="password" id="modalAuthPassword" placeholder="Password (min 6 characters)" 
                            style="width: 100%; padding: 0.75rem; border-radius: 8px; border: 2px solid #e2e8f0; background: white; font-size: 1rem; margin-bottom: 0.75rem;">
                        <button class="btn btn-primary" data-role="signin-password" style="width: 100%; font-size: 1rem; padding: 0.85rem;">
                            Continue
                        </button>
                        <p style="color: #94a3b8; font-size: 0.85rem; margin-top: 0.75rem; text-align: center;">
                            New? We'll create your account automatically
                        </p>
                    </div>
                    
                    <div style="background: #1e293b; padding: 1rem; border-radius: 8px; border-left: 3px solid #fbbf24;">
                        <p style="color: #fbbf24; font-size: 0.85rem; margin: 0; font-weight: 600;">⚠️ Having trouble signing in?</p>
                        <p style="color: #cbd5e0; font-size: 0.8rem; margin: 0.5rem 0 0 0;">If you get an error, try using a different email or create a new account with a fresh password.</p>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        
        modal.addEventListener('click', (e) => {
            const trigger = e.target.closest('[data-role]');
            if (trigger?.dataset.role === 'close-signin-modal') {
                closeSignInModal();
                return;
            }
            if (trigger?.dataset.role === 'signin-password') {
                signInWithPassword();
                return;
            }
            if (e.target === modal) closeSignInModal();
        });
        
        // Add enter key support for password field
        modal.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                const emailFocused = document.activeElement?.id === 'modalAuthEmail';
                const passwordFocused = document.activeElement?.id === 'modalAuthPassword';
                if (emailFocused || passwordFocused) {
                    signInWithPassword();
                }
            }
        });
    }
    
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
        document.getElementById('modalAuthEmail')?.focus();
    }, 100);
}

function closeSignInModal() {
    const modal = document.getElementById('signInModal');
    if (modal) {
        modal.classList.remove('active');
        document.body.style.overflow = '';
    }
}

window.showSignInModal = showSignInModal;
window.closeSignInModal = closeSignInModal;

async function signInWithPassword() {
    if (!sbClient) {
        alert('Authentication not initialized');
        return;
    }
    
    const emailInput = document.getElementById('modalAuthEmail');
    const passwordInput = document.getElementById('modalAuthPassword');
    const email = emailInput?.value.trim();
    const password = passwordInput?.value;
    
    if (!email) {
        alert('Please enter your email');
        emailInput?.focus();
        return;
    }
    
    if (!password) {
        alert('Please enter a password');
        passwordInput?.focus();
        return;
    }
    
    if (password.length < 6) {
        alert('Password must be at least 6 characters');
        passwordInput?.focus();
        return;
    }
    
    // Get the button from the modal
    const btn = document.querySelector('#signInModal .btn-primary');
    const originalText = btn?.textContent;
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Please wait...';
    }
    
    try {
        // First, try to sign in with existing credentials
        const { data: signInData, error: signInError } = await sbClient.auth.signInWithPassword({
            email,
            password
        });
        
        if (signInError) {
            debugError('Sign in error:', signInError);
            
            // Sign-in never creates an account implicitly.
            if (String(signInError.message || '').toLowerCase().includes('email not confirmed')) {
                alert('Please confirm your existing email address before signing in, or contact info@lvrobotics.org.');
            } else {
                alert('Unable to sign in. Check your credentials or contact info@lvrobotics.org for help. New account registration is temporarily paused.');
            }
            return;
        } else if (signInData?.session) {
            // Successful sign in with existing account
            debugLog('Sign in successful:', signInData);
            alert('✓ Welcome back! You\'re now signed in.');
            closeSignInModal();
            // Session is automatically set by Supabase
        } else {
            throw new Error('Sign in did not return a session');
        }
        
        // Wait a moment for the auth state to propagate, then refresh UI
        setTimeout(() => {
            debugLog('Refreshing UI after auth...');
            sbClient.auth.getSession().then(({ data }) => {
                debugLog('Current session after sign in:', data.session);
                updateAuthUI(data.session?.user || null);
            });
        }, 500);
        
    } catch (e) {
        debugError('Authentication error:', e);
        alert(`Error: ${e.message || 'Authentication failed. Please try again.'}`);
    } finally {
        // Re-enable button
        if (btn) {
            btn.disabled = false;
            btn.textContent = originalText || 'Continue';
        }
    }
}

window.signInWithPassword = signInWithPassword;

async function oauthSignIn(provider) {
    try {
        if (!sbClient) return;
        const { error } = await sbClient.auth.signInWithOAuth({
            provider,
            options: { redirectTo: window.location.href }
        });
        if (error) throw error;
        // Modal will close when auth state changes
        closeSignInModal();
    } catch (e) {
        debugError('OAuth sign-in error:', e);
        alert('OAuth sign-in failed.');
    }
}

async function signOut() {
    try {
        await sbClient?.auth.signOut();
        debugLog('User signed out');
    } catch (e) {
        debugError('Sign out error:', e);
    }
}
let currentMedia = null;
let currentMediaType = null;

async function handleImageUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    // Validate MIME type
    const validImageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml'];
    if (!validImageTypes.includes(file.type)) {
        alert(`Invalid image format: ${file.type}\n\nSupported formats: JPEG, PNG, GIF, WebP, SVG`);
        event.target.value = '';
        return;
    }
    
    // Check file size (limit to 10MB)
    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
        const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
        const maxMB = (maxSize / (1024 * 1024)).toFixed(0);
        alert(`Image is too large: ${sizeMB}MB\n\nPlease use an image smaller than ${maxMB}MB.\n\nTip: Use https://tinypng.com to compress.`);
        event.target.value = '';
        return;
    }
    
    const reader = new FileReader();
    reader.onerror = () => {
        debugError('Failed to read image file');
        alert('Failed to read image file. Please try again.');
        event.target.value = '';
    };
    reader.onload = function(e) {
        currentMedia = e.target.result;
        currentMediaType = 'image';
        debugLog(`Image loaded: ${file.name} (${(file.size / 1024).toFixed(2)}KB)`);
        showMediaPreview();
    };
    reader.readAsDataURL(file);
}

async function handleVideoUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    // Validate MIME type
    const validVideoTypes = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo'];
    if (!validVideoTypes.includes(file.type)) {
        alert(`Invalid video format: ${file.type}\n\nSupported formats: MP4, WebM, QuickTime, AVI`);
        event.target.value = '';
        return;
    }
    
    // Check file size (limit to 50MB for videos)
    const maxSize = 50 * 1024 * 1024;
    if (file.size > maxSize) {
        const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
        const maxMB = (maxSize / (1024 * 1024)).toFixed(0);
        alert(`Video is too large: ${sizeMB}MB\n\nPlease use a video smaller than ${maxMB}MB.\n\nTip: Consider uploading a shorter clip or using a compression tool.`);
        event.target.value = '';
        return;
    }
    
    const reader = new FileReader();
    reader.onerror = () => {
        debugError('Failed to read video file');
        alert('Failed to read video file. Please try again.');
        event.target.value = '';
    };
    reader.onload = function(e) {
        currentMedia = e.target.result;
        currentMediaType = 'video';
        debugLog(`Video loaded: ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)}MB)`);
        showMediaPreview();
    };
    reader.readAsDataURL(file);
}

function addLink() {
    const url = prompt('Enter the URL:');
    if (url && url.trim() !== '') {
        currentMedia = url.trim();
        currentMediaType = 'link';
        showMediaPreview();
    }
}

function showMediaPreview() {
    const preview = document.getElementById('mediaPreview');
    if (!preview) return;
    let previewHTML = '';
    
    if (currentMediaType === 'image') {
        previewHTML = `
            <div class="post-media">
                <img src="${currentMedia}" alt="Preview">
                <button data-action="clear-media" style="margin-top: 0.5rem;" class="media-btn">✕ Remove</button>
            </div>
        `;
    } else if (currentMediaType === 'video') {
        previewHTML = `
            <div class="post-media">
                <video controls src="${currentMedia}"></video>
                <button data-action="clear-media" style="margin-top: 0.5rem;" class="media-btn">✕ Remove</button>
            </div>
        `;
    } else if (currentMediaType === 'link') {
        previewHTML = `
            <div class="post-media">
                <a href="${currentMedia}" target="_blank" rel="noopener">🔗 ${currentMedia}</a>
                <button data-action="clear-media" style="margin-top: 0.5rem;" class="media-btn">✕ Remove</button>
            </div>
        `;
    }
    
    preview.innerHTML = previewHTML;
}

function clearMedia() {
    currentMedia = null;
    currentMediaType = null;
    document.getElementById('mediaPreview').innerHTML = '';
    document.getElementById('imageUpload').value = '';
    document.getElementById('videoUpload').value = '';
}

let lastPostAt = 0;
let isSubmittingPost = false;
async function addPost() {
    const textArea = document.getElementById('bulletinText');
    const postsContainer = document.getElementById('bulletinPosts');
    const postBtn = document.querySelector('.post-form .btn.btn-primary');
    const postText = textArea.value.trim();
    
    if (postText === '' && !currentMedia) {
        alert('Please write something or add media before posting!');
        return;
    }

    if (postText.length > 1000) {
        alert('Post too long (max 1000 characters).');
        return;
    }

    if (!sbClient) {
        alert('Sign in is temporarily unavailable. Please try again in a moment.');
        return;
    }

    const { data: sessionData } = await sbClient.auth.getSession();
    if (!sessionData?.session?.user) {
        alert('Please sign in or create an account to post.');
        showSignInModal();
        return;
    }

    const nowTs = Date.now();
    if (nowTs - lastPostAt < 10000) {
        alert('You are posting too fast. Please wait a few seconds.');
        return;
    }

    if (isSubmittingPost) return;
    isSubmittingPost = true;
    if (postBtn) {
        postBtn.disabled = true;
        postBtn.textContent = 'Posting...';
    }
    
    const post = document.createElement('div');
    post.className = 'bulletin-post';
    post.style.animation = 'fadeInUp 0.5s ease';
    
    const now = new Date();
    const timeString = 'Just now';
    
    let mediaHTML = '';
    let thumbnailHTML = '';
    let uploadedUrl = null;
    
    if (currentMedia && currentMediaType === 'image') {
        debugLog('Adding image to post:', currentMedia.substring(0, 50));
        // Upload to Supabase Storage if possible
        uploadedUrl = await tryUploadToSupabase(currentMedia, 'image');
        const url = uploadedUrl || currentMedia;
        // Add error handler for images that fail to load
        mediaHTML = `<img src="${url}" alt="Post image">
                      <div class="media-error" style="display:none; padding:1rem; background:#fee; text-align:center; color:#c00;">⚠️ Image failed to load</div>`;
        thumbnailHTML = `<img src="${url}" alt="Post thumbnail" class="post-thumbnail">`;
    } else if (currentMedia && currentMediaType === 'video') {
        debugLog('Adding video to post');
        uploadedUrl = await tryUploadToSupabase(currentMedia, 'video');
        const url = uploadedUrl || currentMedia;
        // Add error handler for videos that fail to load
        mediaHTML = `<video controls src="${url}"></video>
                      <div class="media-error" style="display:none; padding:1rem; background:#fee; text-align:center; color:#c00;">⚠️ Video failed to load</div>`;
        thumbnailHTML = `<video src="${url}" class="post-thumbnail" muted></video>`;
    } else if (currentMedia && currentMediaType === 'link') {
        debugLog('Adding link to post:', currentMedia);
        // Validate URL format
        let displayUrl = currentMedia;
        try {
            const urlObj = new URL(currentMedia);
            displayUrl = urlObj.hostname || currentMedia;
        } catch (e) {
            debugLog('Invalid URL format:', currentMedia);
        }
        mediaHTML = `<a href="${currentMedia}" target="_blank" rel="noopener noreferrer">🔗 ${displayUrl}</a>`;
        thumbnailHTML = `<div class="post-text-preview">🔗 Link</div>`;
    }
    
    // If no media, show text preview in thumbnail
    if (!thumbnailHTML && postText) {
        const preview = postText.length > 50 ? postText.substring(0, 50) + '...' : postText;
        thumbnailHTML = `<div class="post-text-preview">${escapePostText(preview)}</div>`;
    }
    
    // Store full content in data attributes
    post.setAttribute('data-text', postText);
    post.setAttribute('data-media', mediaHTML);
    const userId = sessionData?.session?.user?.id || 'User';
    post.setAttribute('data-user-id', userId);
    post.dataset.displayAuthor = 'Your post';
    post.setAttribute('data-time', timeString);
    
    post.innerHTML = `
        ${thumbnailHTML}
        <div class="post-author-badge">Your post</div>
    `;
    wirePostMediaErrorHandlers(post);
    
    // Add click handler to open modal
    post.addEventListener('click', () => openPostModal(post));
    
    // Remove one empty placeholder if exists
    const emptyPost = postsContainer.querySelector('.empty-post');
    if (emptyPost) {
        emptyPost.remove();
    }
    
    // Insert new post at the beginning (optimistic UI)
    postsContainer.insertBefore(post, postsContainer.firstChild);
    updatePostCounter();
    textArea.value = '';

    // Persist to Supabase (works for authenticated AND anonymous users)
    let persisted = false;
    const mediaTypeToSave = currentMediaType;
    persisted = await savePostSupabase({
        text: postText,
        mediaType: mediaTypeToSave,
        media: uploadedUrl || currentMedia
    });
    
    // Clear media AFTER saving
    clearMedia();
    
    // If Supabase save failed, save to localStorage as fallback
    if (!persisted) {
        debugLog('Saving post locally (Supabase save failed)');
        savePostLocal({ 
            text: postText, 
            mediaType: mediaTypeToSave, 
            media: uploadedUrl || currentMedia 
        });
    }
    lastPostAt = nowTs;

    // Re-render from Supabase to avoid duplicates and ensure canonical view
    await renderPostsFromSupabase();
    
    // Refresh gallery if new image post was added
    if (mediaTypeToSave === 'image' && persisted) {
        debugLog('Refreshing gallery with new image');
        await loadGalleryFromSupabase();
    }

    if (postBtn) {
        postBtn.disabled = false;
        postBtn.textContent = 'Post';
    }
    isSubmittingPost = false;
}

// Public gallery exclusions are presentation-only; original posts remain intact.
const HIDDEN_COMMUNITY_POST = 'd94dd9a7-dcfe-4bfc-8962-4f0a5f2b3ebb';
function postMediaUrl(value, type) {
    if (!value || typeof value !== 'string') return '';
    if (/^data:(image|video)\/[a-z0-9.+-]+;base64,/i.test(value) && type !== 'link') return value;
    if (/^\/?images\/[a-z0-9_./-]+$/i.test(value) && !value.split('/').includes('..')) return '/' + value.replace(/^\//,'');
    if (type === 'image' && /^\d{10,}-[a-z0-9]+$/i.test(value))
        return 'https://images.unsplash.com/photo-' + value + '?w=800&q=80';
    try {
        const url = new URL(value, 'https://www.lvrobotics.org/');
        if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
    } catch {}
    return '';
}
function postMediaKey(value, type) {
    const media = postMediaUrl(value, type);
    if (!media || media.startsWith('data:')) return media;
    const url = new URL(media, 'https://www.lvrobotics.org/');
    if (['lvrobotics.org','www.lvrobotics.org','lv-robotics.fly.dev'].includes(url.hostname)) {
        url.hostname = 'www.lvrobotics.org';
        if (type !== 'link') url.search = '';
    }
    if (type !== 'link' && (url.hostname === 'images.unsplash.com' || url.pathname.includes('/storage/v1/object/public/'))) url.search = '';
    url.hash = '';
    return url.href;
}
function reservedCommunityMedia() {
    return ["images/community-1.jpg", "images/community-collection/humanoid-demo.webp", "images/community-collection/interview.webp", "images/community-collection/research-conversation.webp", "images/community-collection/stage-talk.webp", "images/community-collection/student-robot.webp", "images/community-collection/ted-larson.webp", "images/community-collection/todd.webp", "images/editorial/atlas.jpg", "images/editorial/factory-palletizing.jpg", "images/editorial/first-arena.jpg", "images/editorial/first-robot.jpg", "images/editorial/mobile-manipulator.jpg", "images/editorial/perseverance.jpg", "images/editorial/spot.jpg", "images/editorial/surgical-xi.jpg", "images/editorial/unitree-g1.jpg", "images/editorial/valkyrie.jpg", "images/hero/community.jpg", "images/hero/gxo-apollo-hero.png", "images/hero/robot-vegas.jpg", "images/hero/unitree-running.jpg", "images/photo-library/ameca.jpg", "images/photo-library/androids.webp", "images/photo-library/bellabot.jpg", "images/photo-library/carton-line.webp", "images/photo-library/delivery-miami.jpg", "images/photo-library/dexterous-testbed.jpg", "images/photo-library/drone-test.jpg", "images/photo-library/factory-machine.jpg", "images/photo-library/figure-kitchen.webp", "images/photo-library/food-packaging.webp", "images/photo-library/food-service.webp", "images/photo-library/humanoid-exhibition.jpg", "images/photo-library/humanoid-fleet.webp", "images/photo-library/humanoid-handling.webp", "images/photo-library/humanoid-line.webp", "images/photo-library/humanoid-programming.jpg", "images/photo-library/industrial-arm.jpg", "images/photo-library/kuka-production.webp", "images/photo-library/lunabotics.jpg", "images/photo-library/mercedes-workstation.webp", "images/photo-library/mobility-expo.jpg", "images/photo-library/nao.jpg", "images/photo-library/packaging-arm.webp", "images/photo-library/pepper.jpg", "images/photo-library/precision-tool.jpg", "images/photo-library/reem-c.jpg", "images/photo-library/robot-expo-2.jpg", "images/photo-library/science-festival.jpg", "images/photo-library/staubli.jpg", "images/photo-library/student-competition.jpg", "images/photo-library/unitree-goodwood.jpg", "images/photo-library/waymo.jpg", "images/photo-collection/ubtech-fleet.webp", "images/photo-collection/optimus-workstation.webp", "images/photo-collection/a07-kitchen.webp", "images/photo-collection/engineai-ces.webp", "images/photo-collection/gray-humanoid-fleet.webp", "images/photo-collection/sophia-interaction.webp", "images/photo-collection/humanlike-lab.webp", "images/photo-collection/asimo-history.webp", "images/photo-collection/delivery-fleet.webp", "images/meetups/casino-robotics-may-2024.webp", "images/meetups/first-meetup-april-2024.webp", "images/meetups/full-room-august-2024.webp", "images/meetups/host-august-2024.webp", "images/meetups/pleo-june-2024.webp", "images/meetups/question-time-august-2024.webp", "images/meetups/robot-demo-june-2024.webp", "images/meetups/show-floor-robot-june-2024.webp"].concat(Array.from(document.querySelectorAll('.lv-community-hero img, .lv-community-paths img, .lv-editorial-photos img'), img => img.getAttribute('src')));
}
function visibleCommunityPosts(rows, reserved = []) {
    const seen = new Set(reserved.map(value => 'media:' + postMediaKey(value, 'image')));
    return rows.filter(p => {
        const key = postMediaKey(p.media_url, p.media_type);
        if (p.id === HIDDEN_COMMUNITY_POST || key.includes('/post_1789591850403_fkh08ixs69b.mp4')) return false;
        const content = String(p.text || '').trim();
        if (!content && !key) return false;
        const identity = key ? 'media:' + key : 'text:' + (p.user_id || '') + ':' + content;
        if (seen.has(identity)) return false;
        seen.add(identity);
        return true;
    });
}
function communityPostLabel(p, currentUserId) {
    if (/^(Admin uploaded image|Gallery:)/i.test(String(p.text || '').trim())) return 'Photo archive';
    return currentUserId && p.user_id === currentUserId ? 'Your post' : 'Community post';
}
function escapePostText(value) {
    return String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

// Update post counter
function updatePostCounter() {
    const postsContainer = document.getElementById('bulletinPosts');
    if (!postsContainer) return;
    
    const totalPosts = postsContainer.querySelectorAll('.bulletin-post:not(.empty-post)').length;
    const galleryTitle = document.querySelector('.gallery-title');
    if (galleryTitle) {
        galleryTitle.textContent = `Latest Community Posts (${totalPosts})`;
    }
    limitVisiblePosts();
}

// Show the newest few posts until the visitor asks for the rest. Display only: nothing is deleted.
const COMMUNITY_POSTS_SHOWN = 3;
function limitVisiblePosts() {
    const toggle = document.getElementById('bulletinToggle');
    const posts = document.querySelectorAll('#bulletinPosts .bulletin-post:not(.empty-post)');
    if (!toggle) return;
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    posts.forEach((post, index) => post.classList.toggle('is-older', !expanded && index >= COMMUNITY_POSTS_SHOWN));
    toggle.hidden = posts.length <= COMMUNITY_POSTS_SHOWN;
    toggle.textContent = expanded ? 'Show fewer posts' : `Show all ${posts.length} posts`;
}
function toggleCommunityPosts() {
    const toggle = document.getElementById('bulletinToggle');
    if (!toggle) return;
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!expanded));
    limitVisiblePosts();
    if (expanded) document.querySelector('.gallery-section')?.scrollIntoView({ block: 'start' });
}

// Persistence helpers
function getSavedPosts() {
    try {
        return JSON.parse(localStorage.getItem('lvrobotics_posts') || '[]');
    } catch {
        return [];
    }
}

function savePostLocal(newPost) {
    const posts = getSavedPosts();
    const now = new Date();
    const postWithMeta = {
        text: newPost.text || '',
        mediaType: newPost.mediaType || null,
        media: newPost.media || null,
        user_id: 'You',
        time: 'Just now',
        createdAt: now.toISOString()
    };
    posts.unshift(postWithMeta);
    localStorage.setItem('lvrobotics_posts', JSON.stringify(posts.slice(0, 50)));
}

function renderSavedPosts() {
    const postsContainer = document.getElementById('bulletinPosts');
    if (!postsContainer) return;

    const saved = visibleCommunityPosts(getSavedPosts().map(p => ({...p, media_url:p.media, media_type:p.mediaType})), reservedCommunityMedia());
    if (!saved.length) return;

    // Clear existing non-empty posts but keep empty placeholders for later removal as we fill
    postsContainer.querySelectorAll('.bulletin-post:not(.empty-post)').forEach(el => el.remove());

    saved.forEach(p => {
        const post = document.createElement('div');
        post.className = 'bulletin-post';
        post.style.animation = 'fadeInUp 0.5s ease';

        let mediaHTML = '';
        let thumbnailHTML = '';

        if (p.media && p.mediaType === 'image') {
            mediaHTML = `<img src="${p.media}" alt="Post image">`;
            thumbnailHTML = `<img src="${p.media}" alt="Post thumbnail" class="post-thumbnail">`;
        } else if (p.media && p.mediaType === 'video') {
            mediaHTML = `<video controls src="${p.media}"></video>`;
            thumbnailHTML = `<video src="${p.media}" class="post-thumbnail" muted></video>`;
        } else if (p.media && p.mediaType === 'link') {
            mediaHTML = `<a href="${p.media}" target="_blank" rel="noopener">🔗 ${p.media}</a>`;
            thumbnailHTML = `<div class="post-text-preview">🔗 Link</div>`;
        }

        if (!thumbnailHTML && p.text) {
            const preview = p.text.length > 50 ? p.text.substring(0, 50) + '...' : p.text;
            thumbnailHTML = `<div class="post-text-preview">${escapePostText(preview)}</div>`;
        }

        post.setAttribute('data-text', p.text || '');
        post.setAttribute('data-media', mediaHTML);
        post.setAttribute('data-user-id', p.user_id || 'User');
        post.dataset.displayAuthor = 'Local draft';
        post.setAttribute('data-time', p.time || '');

        post.innerHTML = `
            ${thumbnailHTML}
            <div class="post-author-badge">Local draft</div>
        `;

        post.addEventListener('click', () => openPostModal(post));

        const emptyPost = postsContainer.querySelector('.empty-post');
        if (emptyPost) emptyPost.remove();

        postsContainer.appendChild(post);
    });

    updatePostCounter();
}

// Try upload to Supabase Storage from a data URL
async function tryUploadToSupabase(dataUrl, kind) {
    try {
        if (!sbClient || !dataUrl.startsWith('data:')) {
            debugError('Supabase client not available or invalid data URL');
            return null;
        }
        
        // Get user ID if authenticated, otherwise use "anonymous"
        const { data: sessionData } = await sbClient.auth.getSession();
        const userId = sessionData?.session?.user?.id || 'anonymous';
        
        // Safely parse base64 data URL
        const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
        if (!mimeMatch) {
            debugError('Invalid base64 data URL format');
            return null;
        }
        const mime = mimeMatch[1];
        const base64String = dataUrl.split(',')[1];
        
        // Validate base64 string exists and is not empty
        if (!base64String || base64String.length === 0) {
            debugError('Empty base64 data in file');
            alert('Error processing media file. Please try again.');
            return null;
        }
        
        // Estimate binary size from base64 (base64 is ~33% larger than binary)
        // If base64 is suspiciously large, check file size
        const estimatedSize = (base64String.length * 3) / 4;
        const maxBytes = kind === 'image' ? (10 * 1024 * 1024) : (50 * 1024 * 1024);
        if (estimatedSize > maxBytes) {
            const sizeMB = (estimatedSize / (1024 * 1024)).toFixed(2);
            const maxMB = (maxBytes / (1024 * 1024)).toFixed(0);
            alert(`Processed file is too large: ${sizeMB}MB\n\nPlease use a file smaller than ${maxMB}MB.`);
            return null;
        }
        
        const ext = mime.split('/')[1] || (kind === 'image' ? 'png' : 'mp4');
        const fileName = `${userId}/post_${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
        
        // Convert base64 to binary with error handling
        let bin, buf;
        try {
            bin = atob(base64String);
            buf = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        } catch (decodeError) {
            debugError('Failed to decode base64 data:', decodeError);
            alert('Error processing media file (corrupted or invalid format). Please try uploading again.');
            return null;
        }
        
        const file = new File([buf], fileName, { type: mime });
        
        debugLog(`Attempting to upload to community-media bucket... (${(file.size / (1024 * 1024)).toFixed(2)}MB)`, fileName);
        const { error } = await sbClient.storage.from('community-media').upload(fileName, file, { upsert: false });
        
        if (error) {
            debugError('Supabase upload error:', error);
            
            // Network connectivity issues
            if (error.message.includes('net') || error.message.includes('connection') || error.message.includes('timeout')) {
                alert('Network error: Could not connect to server.\n\nThe photo/video will be saved temporarily in your browser.\n\nPlease check your internet connection and try again.');
                return dataUrl; // Return the data URL to save locally as fallback
            }
            
            // If bucket doesn't exist, explain the issue
            if (error.message.includes('Bucket not found') || error.message.includes('not found')) {
                alert('Storage bucket not set up yet.\n\nThe photo/video will be saved temporarily in your browser.\n\nTo enable permanent cloud storage, please create the "community-media" bucket in your Supabase dashboard.');
                // Save locally as fallback
                return dataUrl; // Return the data URL to save locally
            }
            
            // Permission denied or other upload errors
            if (error.message.includes('permissions') || error.message.includes('not authorized')) {
                alert('Permission denied: You do not have permission to upload.\n\nPlease make sure you are signed in and try again.');
                return null;
            }
            
            // File too large on server side
            if (error.message.includes('413') || error.message.includes('too large') || error.message.includes('payload')) {
                alert(`Upload failed: File is too large.\n\nError: ${error.message}`);
                return null;
            }
            
            // Rate limiting or server errors
            if (error.message.includes('429') || error.message.includes('rate') || error.message.includes('5')) {
                alert('Server busy: Please wait a moment and try again.');
                return null;
            }
            
            debugError('Detailed error:', { message: error.message, status: error.status, statusText: error.statusText });
            alert(`Upload failed: ${error.message || 'Unknown error occurred'}`);
            return null;
        }
        
        try {
            const { data } = sbClient.storage.from('community-media').getPublicUrl(fileName);
            debugLog('Successfully uploaded to Supabase:', data.publicUrl);
            return data.publicUrl;
        } catch (urlError) {
            debugError('Failed to get public URL:', urlError);
            alert('Upload completed but could not generate public URL. Please try again.');
            return null;
        }
    } catch (e) {
        debugError('Upload failed with exception:', e);
        const errorMsg = e.message || 'Unknown error';
        
        // Check for specific error types
        if (e.name === 'TypeError' && errorMsg.includes('network')) {
            alert('Network error: Could not connect to upload server.\n\nPlease check your internet connection.');
            return dataUrl;
        }
        
        alert(`Failed to upload media: ${errorMsg}\n\nThe file will be saved temporarily in your browser.`);
        return dataUrl; // Return data URL as fallback
    }
}

// Save post to Supabase table
async function savePostSupabase(post) {
    try {
        debugLog('💾 Attempting to save post to database:', post);
        if (!sbClient) {
            debugError('❌ Supabase client not initialized');
            return false;
        }
        const { data: sessionData } = await sbClient.auth.getSession();
        const userId = sessionData?.session?.user?.id || null;
        debugLog('👤 User ID:', userId || 'anonymous');
        const insertData = {
            text: post.text || '',  // Always send text, empty string if null
            media_url: post.media || null,
            media_type: post.mediaType || null,
            user_id: userId
        };
        debugLog('📤 Inserting data:', insertData);
        const { data, error } = await sbClient.from('posts').insert(insertData);
        if (error) {
            debugError('❌ Supabase insert error:', error);
            debugError('❌ Error details:', JSON.stringify(error));
            alert(`Failed to save post: ${error.message || 'Unknown error'}\n\nPlease try again or contact support.`);
            return false;
        }
        debugLog('✅ Post saved successfully!', data);
        return true;
    } catch (e) {
        debugError('❌ savePostSupabase failed:', e);
        return false;
    }
}

// Load posts from Supabase, fallback to local
async function renderPostsFromSupabase() {
    const postsContainer = document.getElementById('bulletinPosts');
    if (!postsContainer) {
        debugLog('❌ No bulletinPosts container found');
        return;
    }
    
    debugLog('📋 Loading posts from database...');
    
    try {
        if (!sbClient) {
            debugLog('⚠️ Supabase client not available, using local storage');
            renderSavedPosts();
            return;
        }
        
        debugLog('🔍 Fetching posts from Supabase...');
        const { data, error } = await sbClient
            .from('posts')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(50);
        
        debugLog('📦 Query result:', { data, error });
        
        if (error) {
            debugError('Database error:', error);
            // If table doesn't exist (404) or other DB error, use local storage
            if (error.code === 'PGRST116' || error.message.includes('not found') || error.message.includes('404')) {
                debugLog('Posts table not found or not accessible, using local storage');
            }
            renderSavedPosts();
            return;
        }

        // Clear current non-empty posts
        postsContainer.querySelectorAll('.bulletin-post:not(.empty-post)').forEach(el => el.remove());

        const { data: sessionData } = await sbClient.auth.getSession();
        const currentUserId = sessionData?.session?.user?.id;

        const unique = visibleCommunityPosts(data || [], reservedCommunityMedia());

        unique.forEach(p => {
            debugLog('Rendering post:', p); // Debug: see the post data
            const post = document.createElement('div');
            post.className = 'bulletin-post';
            post.style.animation = 'fadeInUp 0.5s ease';
            post.dataset.postId = p.id;
            post.dataset.userId = p.user_id || '';
            let mediaHTML = '';
            let thumbnailHTML = '';
            
            const safeMedia = escapePostText(postMediaUrl(p.media_url, p.media_type));
            if (safeMedia && p.media_type === 'image') {
                const imageUrl = safeMedia;
                // Add error handler for images that fail to load
                mediaHTML = `<img src="${imageUrl}" alt="Post image">
                              <div class="media-error" style="display:none; padding:1rem; background:#fee; text-align:center; color:#c00;">⚠️ Image failed to load</div>`;
                thumbnailHTML = `<img src="${imageUrl}" alt="Post thumbnail" class="post-thumbnail" loading="lazy" style="background: #f0f0f0;">`;
                debugLog('Image post - URL:', imageUrl); // Debug
            } else if (safeMedia && p.media_type === 'video') {
                // Add error handler for videos that fail to load
                mediaHTML = `<video controls src="${safeMedia}"></video>
                              <div class="media-error" style="display:none; padding:1rem; background:#fee; text-align:center; color:#c00;">⚠️ Video failed to load</div>`;
                thumbnailHTML = `<video src="${safeMedia}" class="post-thumbnail" muted></video>`;
            } else if (safeMedia && p.media_type === 'link') {
                // Validate and display URL
                let displayUrl = p.media_url;
                try {
                    const urlObj = new URL(p.media_url);
                    displayUrl = urlObj.hostname || p.media_url;
                } catch (e) {
                    debugLog('Invalid URL format:', p.media_url);
                }
                mediaHTML = `<a href="${safeMedia}" target="_blank" rel="noopener noreferrer">🔗 ${escapePostText(displayUrl)}</a>`;
                thumbnailHTML = `<div class="post-text-preview">🔗 Link</div>`;
            }
            if (!thumbnailHTML && p.text) {
                const preview = p.text.length > 50 ? p.text.substring(0, 50) + '...' : p.text;
                thumbnailHTML = `<div class="post-text-preview">${escapePostText(preview)}</div>`;
            }
            debugLog('MediaHTML:', mediaHTML); // Debug: see what media HTML is created
            post.setAttribute('data-text', p.text || '');
            post.setAttribute('data-media', mediaHTML);
            post.setAttribute('data-user-id', p.user_id || 'User');
            post.setAttribute('data-time', new Date(p.created_at).toLocaleString());
            post.dataset.displayAuthor = communityPostLabel(p, currentUserId);
            const canDelete = currentUserId && p.user_id === currentUserId;
            post.innerHTML = `
                ${thumbnailHTML}
                <div class="post-author-badge">${communityPostLabel(p, currentUserId)}${canDelete ? ' · <button class="media-btn" data-delete="1">Delete</button>' : ''}</div>
            `;
            wirePostMediaErrorHandlers(post);
            
            // Add click handler to open modal (but not for delete button)
            post.addEventListener('click', (e) => {
                // Don't open modal if clicking delete button
                if (e.target.closest('[data-delete="1"]')) return;
                openPostModal(post);
            });
            
            if (canDelete) {
                const delBtn = post.querySelector('button[data-delete="1"]');
                delBtn?.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    await deletePostSupabase(p.id, p.media_url);
                    post.remove();
                    updatePostCounter();
                });
            }
            const emptyPost = postsContainer.querySelector('.empty-post');
            if (emptyPost) emptyPost.remove();
            postsContainer.appendChild(post);
        });
        updatePostCounter();
    } catch (e) {
        debugError('Fetch posts failed:', e);
        renderSavedPosts();
    }
}

// Render posts on load
document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('bulletinPosts')) {
        renderPostsFromSupabase();
    }
});

// Open post in modal
function openPostModal(postElement) {
    debugLog('Opening modal for post:', postElement);
    const text = postElement.getAttribute('data-text');
    const media = postElement.getAttribute('data-media');
    const author = postElement.dataset.displayAuthor || 'Community post';
    const time = postElement.getAttribute('data-time');
    
    debugLog('Post data:', { text, media, author, time });
    
    // Create modal if it doesn't exist
    let modal = document.getElementById('postModal');
    if (!modal) {
        debugLog('Creating new modal');
        modal = document.createElement('div');
        modal.id = 'postModal';
        modal.className = 'post-modal';
        modal.innerHTML = `
            <div class="modal-content">
                <button class="modal-close" data-role="close-post-modal">&times;</button>
                <div class="modal-header">
                    <span class="modal-author"></span>
                    <span class="modal-time"></span>
                </div>
                <div class="modal-media"></div>
                <div class="modal-text"></div>
            </div>
        `;
        document.body.appendChild(modal);
        
        // Close on background click
        modal.addEventListener('click', (e) => {
            const trigger = e.target.closest('[data-role]');
            if (trigger?.dataset.role === 'close-post-modal') {
                closePostModal();
                return;
            }
            if (e.target === modal) closePostModal();
        });
    }
    
    // Update modal content
    modal.querySelector('.modal-author').textContent = author;
    modal.querySelector('.modal-time').textContent = time;
    // Safely inject media content using innerHTML only for trusted HTML from our system
    const mediaDiv = modal.querySelector('.modal-media');
    mediaDiv.innerHTML = ''; // Clear first
    if (media) {
        // Media HTML is constructed by our code only from database URLs, so it's safe
        mediaDiv.innerHTML = media;
        wirePostMediaErrorHandlers(mediaDiv);
    }
    modal.querySelector('.modal-text').textContent = author === 'Photo archive' ? '' : (text || '');
    
    debugLog('Showing modal');
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

// Close modal
function closePostModal() {
    const modal = document.getElementById('postModal');
    if (modal) {
        modal.classList.remove('active');
        document.body.style.overflow = '';
    }
}

function wirePostMediaErrorHandlers(root) {
    if (!root) return;
    root.querySelectorAll('img, video').forEach((el) => {
        if (el.dataset.errorBound === '1') return;
        el.dataset.errorBound = '1';
        el.addEventListener('error', () => {
            el.style.display = 'none';
            const mediaErr = el.parentElement?.querySelector('.media-error');
            if (mediaErr) mediaErr.style.display = 'block';
        });
    });
}

function initDeclarativeActions() {
    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-action]');
        if (!trigger) return;

        const action = trigger.dataset.action;
        switch (action) {
            case 'request-magic-link':
                e.preventDefault();
                requestMagicLink();
                break;
            case 'oauth-google':
                e.preventDefault();
                oauthSignIn('google');
                break;
            case 'oauth-github':
                e.preventDefault();
                oauthSignIn('github');
                break;
            case 'sign-out':
                e.preventDefault();
                signOut();
                break;
            case 'show-signin-modal':
                e.preventDefault();
                showSignInModal();
                break;
            case 'select-image':
                e.preventDefault();
                document.getElementById('imageUpload')?.click();
                break;
            case 'select-video':
                e.preventDefault();
                document.getElementById('videoUpload')?.click();
                break;
            case 'add-link':
                e.preventDefault();
                addLink();
                break;
            case 'add-post':
                e.preventDefault();
                addPost();
                break;
            case 'toggle-posts':
                e.preventDefault();
                toggleCommunityPosts();
                break;
            case 'clear-media':
                e.preventDefault();
                clearMedia();
                break;
            default:
                break;
        }
    });

    document.getElementById('imageUpload')?.addEventListener('change', handleImageUpload);
    document.getElementById('videoUpload')?.addEventListener('change', handleVideoUpload);

    document.querySelectorAll('[data-sponsorship-value]').forEach((el) => {
        el.addEventListener('click', () => {
            const target = document.getElementById('sponsorshipType');
            if (target) {
                target.value = el.dataset.sponsorshipValue || '';
                target.dispatchEvent(new Event('change', { bubbles: true }));
            }
        });
    });

}

function requestMagicLink() {
    showSignInModal();
}

document.addEventListener('DOMContentLoaded', () => {
    initDeclarativeActions();
    wirePostMediaErrorHandlers(document);
});

// Make closePostModal available globally
window.closePostModal = closePostModal;

// Add enter key support for posting
document.getElementById('bulletinText')?.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && e.ctrlKey) {
        addPost();
    }
});

// Animate elements on scroll
const observerOptions = {
    threshold: 0.1,
    rootMargin: '0px 0px -100px 0px'
};

const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            entry.target.style.animation = 'fadeInUp 0.8s ease forwards';
            observer.unobserve(entry.target);
        }
    });
}, observerOptions);

// Observe all cards and sections
document.querySelectorAll('.photo-card, .event-card, .workshop-card, .competition-item, .founder-card, .future-image, .future-text').forEach(el => {
    el.style.opacity = '0';
    observer.observe(el);
});

// Form submission handling
document.querySelector('.partner-form form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    
    // Get form data
    const formData = new FormData(e.target);
    const data = Object.fromEntries(formData);
    
    // In a real application, you would send this data to a server
    debugLog('Form submitted:', data);
    
    // Show success message
    alert('Thank you for your interest! We will get back to you soon.');
    
    // Reset form
    e.target.reset();
});

// Add hover effects to buttons
document.querySelectorAll('.btn').forEach(btn => {
    btn.addEventListener('mouseenter', function() {
        this.style.transform = 'translateY(-3px) scale(1.05)';
    });
    
    btn.addEventListener('mouseleave', function() {
        this.style.transform = 'translateY(0) scale(1)';
    });
});

// Logo animation on hover
const logo = document.getElementById('logo');
if (logo) {
    logo.addEventListener('mouseenter', () => {
        logo.style.animation = 'none';
        logo.style.transform = 'rotate(360deg) scale(1.1)';
    });
    
    logo.addEventListener('mouseleave', () => {
        logo.style.transform = 'rotate(0deg) scale(1)';
        setTimeout(() => {
            logo.style.animation = 'float 3s ease-in-out infinite';
        }, 500);
    });
}

// Add loading animation
window.addEventListener('load', () => {
    document.body.style.opacity = '0';
    setTimeout(() => {
        document.body.style.transition = 'opacity 0.5s ease';
        document.body.style.opacity = '1';
    }, 100);
});

// Counter animation for stats
// NOTE: Stat count-up is handled exclusively by initCountUp() (see below).
// The previous statsObserver/animateCounter system was removed because it
// competed with initCountUp() over the same .stat-number elements, which
// left the numbers frozen at partial values (e.g. 32+ instead of 500+).

// Add dynamic year to footer
const currentYear = new Date().getFullYear();
const footerYear = document.querySelector('.footer-bottom p');
if (footerYear) {
    footerYear.textContent = `© ${currentYear} LV Robotics. All rights reserved.`;
}

// Easter egg: Konami code
let konamiCode = [];
const konamiSequence = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];

document.addEventListener('keydown', (e) => {
    konamiCode.push(e.key);
    konamiCode = konamiCode.slice(-10);
    
    if (konamiCode.join(',') === konamiSequence.join(',')) {
        document.body.style.animation = 'rainbow 2s infinite';
        setTimeout(() => {
            document.body.style.animation = 'none';
            alert('🤖 You found the secret robot code! 🤖');
        }, 2000);
    }
});

// Add rainbow animation
const rainbowStyle = document.createElement('style');
rainbowStyle.textContent = `
    @keyframes rainbow {
        0% { filter: hue-rotate(0deg); }
        100% { filter: hue-rotate(360deg); }
    }
`;
document.head.appendChild(rainbowStyle);

// Community Highlights - Load gallery images from Supabase
async function loadFallbackGallery() {
    // Show placeholder gallery with local images
    const container = document.getElementById('galleryContainer');
    const indicatorsContainer = document.getElementById('galleryIndicators');
    
    if (!container || !indicatorsContainer) return;
    
    debugLog('Loading fallback gallery with placeholder images...');
    
    const fallbackImages = [
        { src: 'images/Anybots.jpg', alt: 'Anybots - Community Robots' },
        { src: 'images/unitree_running.jpg', alt: 'Unitree Robot in Motion' },
        { src: 'images/Humanoid_bending.jpg', alt: 'Humanoid Robot Demo' },
        { src: 'images/Robot_Vegas.png', alt: 'Robot Vegas Project' },
        { src: 'images/humanoid.jpg', alt: 'Humanoid Showcase' },
    ];
    
    // CRITICAL: Clear loading message and reset container
    container.innerHTML = '';
    indicatorsContainer.innerHTML = '';
    
    fallbackImages.forEach((imageData, index) => {
        const slide = document.createElement('a');
        slide.href = 'community.html';
        slide.className = 'gallery-slide';
        slide.style.cssText = 'position: absolute; top: 0; left: 0; width: 100%; height: 100%; opacity: 0;';
        if (index === 0) {
            slide.classList.add('active');
            slide.style.opacity = '1';
        }
        
        const img = document.createElement('img');
        img.src = imageData.src;
        img.alt = imageData.alt;
        img.className = 'gallery-image';
        
        slide.appendChild(img);
        container.appendChild(slide);
        
        const indicator = document.createElement('span');
        indicator.className = 'indicator';
        indicator.dataset.slide = index;
        if (index === 0) indicator.classList.add('active');
        indicatorsContainer.appendChild(indicator);
    });
    
    initializeGalleryRotation();
    debugLog('Fallback gallery loaded with ' + fallbackImages.length + ' placeholder images');
}

async function loadGalleryFromSupabase() {
    const container = document.getElementById('galleryContainer');
    const indicatorsContainer = document.getElementById('galleryIndicators');
    
    if (!container || !indicatorsContainer) {
        debugLog('Gallery containers not found');
        return;
    }
    
    // Wait for Supabase to be ready (with timeout)
    let attempts = 0;
    const maxAttempts = 30; // 3 seconds max
    while (!sbClient && attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 100));
        attempts++;
    }
    
    if (!sbClient) {
        debugLog('Supabase client not initialized after timeout, showing fallback gallery');
        loadFallbackGallery();
        return;
    }
    
    try {
        debugLog('Fetching gallery images from Supabase...');
        
        // Fetch from gallery table (only active items), sorted by display order then newest first
        const { data, error } = await sbClient
            .from('gallery')
            .select('id, media_url, media_type, title, description, created_at, display_order')
            .eq('active', true)
            .order('display_order', { ascending: true })
            .order('created_at', { ascending: false })
            .limit(50);
        
        if (error) {
            debugError('Error fetching gallery images:', error);
            loadFallbackGallery();
            return;
        }
        
        debugLog('Gallery query result:', { data, error });
        
        if (!data || data.length === 0) {
            debugLog('⚠️ No images found in gallery, showing fallback');
            loadFallbackGallery();
            return;
        }
        
        debugLog(`Found ${data.length} image posts for gallery`);
        
        // CRITICAL: Clear loading message and reset container
        container.innerHTML = '';
        indicatorsContainer.innerHTML = '';
        
        // Better diagnostics
        const computed = window.getComputedStyle(container);
        debugLog('=== GALLERY DEBUG INFO ===');
        debugLog(`✓ Container found: ${container.id} / ${container.className}`);
        debugLog(`  offsetWidth: ${container.offsetWidth}px`);
        debugLog(`  offsetHeight: ${container.offsetHeight}px`);
        debugLog(`  CSS height: ${computed.height}`);
        debugLog(`  CSS width: ${computed.width}`);
        debugLog(`  CSS position: ${computed.position}`);
        debugLog(`  CSS display: ${computed.display}`);
        
        data.forEach((post, index) => {
            // Create slide
            const slide = document.createElement('a');
            slide.href = 'community.html';
            slide.className = 'gallery-slide';
            slide.style.cssText = 'position: absolute; top: 0; left: 0; width: 100%; height: 100%; opacity: 0;';
            if (index === 0) {
                slide.classList.add('active');
                slide.style.opacity = '1';
            }
            
            const img = document.createElement('img');
            // Handle different URL formats
            let imageUrl = post.media_url;
            if (imageUrl) {
                if (!imageUrl.startsWith('http') && !imageUrl.startsWith('/')) {
                    // Assume it's an Unsplash photo ID
                    imageUrl = `https://images.unsplash.com/photo-${imageUrl}?w=800&q=80`;
                }
                // If it starts with / or http, use as-is
            }
            img.src = imageUrl;
            img.alt = post.title || post.description || `Community Highlight ${index + 1}`;
            img.className = 'gallery-image';
            img.style.cssText = 'display: block; width: 100%; height: 100%; object-fit: cover; position: absolute; top: 0; left: 0;';
            
            // Add error handling with retry
            img.onerror = function() {
                debugError('Failed to load image:', imageUrl);
                // Try one more time with cache buster
                if (!this.dataset.retried) {
                    this.dataset.retried = true;
                    this.src = imageUrl + (imageUrl.includes('?') ? '&' : '?') + 'cache=' + Math.random();
                } else {
                    // Show placeholder with post text
                    this.style.display = 'none';
                    const placeholder = document.createElement('div');
                    placeholder.style.cssText = `
                        width: 100%;
                        height: 100%;
                        background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        color: #94a3b8;
                        text-align: center;
                        padding: 2rem;
                        font-size: 0.9rem;
                    `;
                    placeholder.textContent = post.text || 'Community highlight';
                    slide.appendChild(placeholder);
                }
            };
            
            img.onload = function() {
                debugLog('Image loaded successfully:', imageUrl);
            };
            
            slide.appendChild(img);
            container.appendChild(slide);
            
            // Create indicator
            const indicator = document.createElement('span');
            indicator.className = 'indicator';
            indicator.dataset.slide = index;
            if (index === 0) indicator.classList.add('active');
            indicatorsContainer.appendChild(indicator);
        });
        
        // Initialize rotation with the new slides
        debugLog(`📸 About to initialize rotation, container has ${container.children.length} children`);
        debugLog(`  Container offset dimensions: ${container.offsetWidth} × ${container.offsetHeight}`);
        
        // Check first slide
        if (container.children.length > 0) {
            const firstSlide = container.children[0];
            debugLog(`  First slide computed height: ${window.getComputedStyle(firstSlide).height}`);
            debugLog(`  First slide opacity: ${window.getComputedStyle(firstSlide).opacity}`);
        }
        
        initializeGalleryRotation();
        debugLog('✓ Gallery rotation initialized with ' + data.length + ' images');
        
    } catch (err) {
        debugError('Exception loading gallery:', err);
        loadFallbackGallery();
    }
}

// Community Highlights - Auto-rotating gallery
let galleryRotationInterval = null; // Store interval ID to prevent duplicates
let galleryRotationStartTimeout = null;
let galleryVisibilityHandler = null;

function initializeGalleryRotation() {
    const slides = Array.from(document.querySelectorAll('.gallery-slide'));
    const indicators = Array.from(document.querySelectorAll('.indicator'));
    
    debugLog(`🎬 Gallery rotation START: Found ${slides.length} slides and ${indicators.length} indicators`);
    
    if (slides.length === 0) {
        debugError('🎬 Gallery rotation FAILED: No slides found!');
        return;
    }
    
    let currentSlide = 0;
    const totalSlides = slides.length;
    
    // Set first slide as active
    debugLog('🎬 Removing active class from all slides...');
    slides.forEach(slide => {
        slide.classList.remove('active');
    });
    
    debugLog('🎬 Setting first slide to active');
    slides[0].classList.add('active');
    
    if (indicators.length > 0) {
        indicators.forEach(ind => ind.classList.remove('active'));
        indicators[0].classList.add('active');
    }
    
    // Verify first slide is now active
    const firstSlideActive = slides[0].classList.contains('active');
    const firstIndicatorActive = indicators.length > 0 ? indicators[0].classList.contains('active') : null;
    debugLog(`🎬 Verification: First slide active=${firstSlideActive}, First indicator active=${firstIndicatorActive}`);
    
    function showSlide(n) {
        debugLog(`🎬 ROTATE: Activating slide ${n}/${totalSlides}`);
        
        // Show which slide is becoming inactive
        const activeBeforeCount = slides.filter(s => s.classList.contains('active')).length;
        debugLog(`  - Slides with active class before: ${activeBeforeCount}`);
        
        // Remove active class from all slides
        slides.forEach((slide, idx) => {
            const hadActive = slide.classList.contains('active');
            slide.classList.remove('active');
            slide.style.opacity = '0'; // Explicitly hide via opacity
            if (hadActive) debugLog(`  - Removed active from slide ${idx}`);
        });
        
        // Remove active class from all indicators
        indicators.forEach((indicator, idx) => {
            const hadActive = indicator.classList.contains('active');
            indicator.classList.remove('active');
            if (hadActive) debugLog(`  - Removed active from indicator ${idx}`);
        });
        
        // Add active class to current slide
        slides[n].classList.add('active');
        slides[n].style.opacity = '1'; // Explicitly show via opacity
        debugLog(`  - Added active to slide ${n}`);
        
        // Add active class to indicator
        if (indicators[n]) {
            indicators[n].classList.add('active');
            debugLog(`  - Added active to indicator ${n}`);
        }
        
        // Verify
        const activeAfterCount = slides.filter(s => s.classList.contains('active')).length;
        debugLog(`  - Slides with active class after: ${activeAfterCount} (should be 1)`);
    }
    
    function nextSlide() {
        currentSlide = (currentSlide + 1) % totalSlides;
        debugLog(`🎬 nextSlide() called - moving to slide ${currentSlide}`);
        showSlide(currentSlide);
    }
    
    const stopGalleryRotation = () => {
        if (galleryRotationStartTimeout) {
            clearTimeout(galleryRotationStartTimeout);
            galleryRotationStartTimeout = null;
        }
        if (galleryRotationInterval) {
            clearInterval(galleryRotationInterval);
            galleryRotationInterval = null;
            debugLog('🎬 Cleared previous rotation interval');
        }
    };

    const startGalleryRotation = () => {
        stopGalleryRotation();
        if (document.hidden) return;
        debugLog('🎬 Starting auto-rotate timer (first rotation in 3 seconds)');
        galleryRotationStartTimeout = setTimeout(() => {
            debugLog('🎬 TIMER FIRED: First auto-rotation executing');
            nextSlide();
            galleryRotationInterval = setInterval(() => {
                debugLog('🎬 INTERVAL FIRED: Regular rotation executing');
                nextSlide();
            }, 5000);
            debugLog('🎬 Rotation interval started (repeats every 5 seconds)');
        }, 3000);
    };

    if (galleryVisibilityHandler) {
        document.removeEventListener('visibilitychange', galleryVisibilityHandler);
    }
    galleryVisibilityHandler = () => {
        if (document.hidden) {
            stopGalleryRotation();
        } else {
            startGalleryRotation();
        }
    };
    document.addEventListener('visibilitychange', galleryVisibilityHandler);

    startGalleryRotation();
    
    // Allow clicking indicators to navigate
    indicators.forEach((indicator, index) => {
        indicator.addEventListener('click', () => {
            debugLog(`🎬 Indicator clicked: Navigation to slide ${index}`);
            currentSlide = index;
            showSlide(currentSlide);
        });
    });
    
    debugLog(`🎬 Gallery rotation READY with ${totalSlides} slides`);
}

// Initialize gallery from Supabase when DOM is ready
async function initializeGallery() {
    debugLog('📸 Initializing gallery...');

    const ready = await waitForSbClient(50, 100);
    if (!ready) {
        console.warn('⚠️ Supabase not ready after 5 seconds, using fallback');
        loadFallbackGallery();
        return;
    }
    
    debugLog('✅ Supabase ready, loading gallery...');
    try {
        await loadGalleryFromSupabase();
    } catch (err) {
        console.error('Gallery initialization error:', err);
        loadFallbackGallery();
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        initializeGallery();
        loadUpcomingEvents();
        loadPastEvents();
    });
} else {
    initializeGallery();
    loadUpcomingEvents();
    loadPastEvents();
}

// ============================================
// Count-up animation for stat numbers
// ============================================
function initCountUp() {
    const els = document.querySelectorAll('.stats-band .stat-number, .vv-stat .num, .vision-teaser-stats .num');
    if (!els.length) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const parse = (txt) => {
        const m = txt.trim().match(/^([^\d]*)([\d.,]+)(.*)$/);
        if (!m) return null;
        return { prefix: m[1], num: parseFloat(m[2].replace(/,/g, '')), suffix: m[3] };
    };
    const fmt = (n) => Math.round(n).toLocaleString('en-US');

    const animate = (el, target, prefix, suffix) => {
        const dur = 1400;
        const start = performance.now();
        const tick = (now) => {
            const p = Math.min((now - start) / dur, 1);
            const eased = 1 - Math.pow(1 - p, 3);
            el.textContent = prefix + fmt(target * eased) + suffix;
            if (p < 1) requestAnimationFrame(tick);
            else el.textContent = prefix + fmt(target) + suffix;
        };
        requestAnimationFrame(tick);
    };

    const obs = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting && !entry.target.dataset.counted) {
                const parsed = parse(entry.target.textContent);
                if (parsed) {
                    entry.target.dataset.counted = '1';
                    entry.target.textContent = parsed.prefix + '0' + parsed.suffix;
                    animate(entry.target, parsed.num, parsed.prefix, parsed.suffix);
                }
                obs.unobserve(entry.target);
            }
        });
    }, { threshold: 0.4 });

    els.forEach(el => obs.observe(el));
}

// ============================================
// Site-wide sticky navbar
// ============================================
function injectNavbar() {
    if (document.querySelector('.lv-public-header, .site-nav')) return;
    const path = window.location.pathname.toLowerCase();
    const page = path.substring(path.lastIndexOf('/') + 1) || 'index.html';

    const links = [
        { label: 'Home', href: 'index.html#home', match: ['index.html', ''] },
        { label: 'Vision 2040', href: 'vision.html', match: ['vision.html'] },
        { label: 'Robot Intel', href: 'robots.html', match: ['robots.html'] },
        { label: 'Events', href: 'index.html#events', match: ['event.html'] },
        { label: 'Community', href: 'community.html', match: ['community.html', 'bulletin.html'] },
        { label: 'About', href: 'about.html', match: ['about.html'] },
        { label: 'Sponsorship', href: 'sponsorship.html', match: ['sponsorship.html'] },
        { label: 'Contact', href: 'contact.html', match: ['contact.html'] }
    ];
    const linksHtml = links.map(l => {
        const active = l.match.includes(page) ? ' active' : '';
        return `<a class="site-nav-link${active}" href="${l.href}">${l.label}</a>`;
    }).join('');

    const nav = document.createElement('header');
    nav.className = 'site-nav';
    nav.innerHTML = `
        <div class="site-nav-inner">
            <a class="site-nav-brand" href="index.html#home">
                <img src="images/lv-robotics-mark-2026.png" alt="LV Robotics">
                <span>LV Robotics</span>
            </a>
            <nav class="site-nav-links">${linksHtml}</nav>
            <div class="site-nav-actions">
                <a class="site-nav-join" href="membership.html">Join</a>
                <button class="site-nav-toggle" aria-label="Open menu"><span></span><span></span><span></span></button>
            </div>
        </div>`;
    document.body.insertBefore(nav, document.body.firstChild);
    document.body.classList.add('has-site-nav');

    // Mobile toggle reuses the existing slide-out menu logic
    nav.querySelector('.site-nav-toggle').addEventListener('click', () => {
        document.getElementById('hamburgerMenu')?.click();
    });

    // Solidify navbar after scrolling
    const onScroll = () => nav.classList.toggle('scrolled', window.pageYOffset > 30);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
}

// ============================================
// Site-wide Community Bulletin floating button
// ============================================
function injectBulletinFab() {
    if (document.querySelector('.lv-public-header')) return;
    const path = window.location.pathname.toLowerCase();
    // Don't show on the destination page itself, or on admin
    if (path.endsWith('community.html') || path.endsWith('admin.html')) return;
    if (document.querySelector('.bulletin-cta')) return; // avoid duplicates
    const cta = document.createElement('div');
    cta.className = 'bulletin-cta';
    cta.innerHTML = '<a href="community.html" class="btn-bulletin" aria-label="Community Bulletin Board">Community Bulletin</a>';
    document.body.appendChild(cta);
}

// ============================================
// Dynamic Events Loading
// ============================================
async function loadUpcomingEvents() {
    if (!window.LVEventCalendar || !document.querySelector('#events .events-grid')) return;
    return window.LVEventCalendar.refresh(async () => {
        const ready = sbClient ? true : await waitForSbClient(20, 250);
        return ready ? sbClient : null;
    });
}
async function loadPastEvents() {
    return loadUpcomingEvents();
}

// ============================================
// ReadyForRobots intelligence (robots.html)
// Data is proxied same-origin via nginx /rfr-api/ to avoid CORS.
// ============================================
const RFR_API_BASE = '/rfr-api';
const RFR_FETCH_TIMEOUT_MS = 20000;
const RFR_FETCH_RETRIES = 1;
const RFR_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const RFR_CACHE_KEYS = {
    benchmark: 'rfr_cache_benchmark',
    brief: 'rfr_cache_brief'
};

// Humanoid directory. Source: humanoid.guide. Built by scripts/update_main_js_catalog.py; null means the source publishes no value.
const MASTER_HUMANOID_CATALOG = [
 {
  "name": "1X NEO",
  "vendor": "1X Technologies",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/10/NEOs.webp",
  "product_link": "https://humanoid.guide/product/neo/",
  "website": "https://www.1x.tech",
  "country": "US",
  "status": "Prototype",
  "compute": "1X NEO Cortex (NVIDIA Jetson Thor)",
  "markets": "Consumer home use",
  "llm": "Built-in LLM + Redwood AI vision-language model for learning & chores.",
  "height_cm": "170",
  "weight_kg": "30",
  "payload_kg": "70",
  "dof_overall": "75",
  "runtime_hours": "4"
 },
 {
  "name": "NEO Gamma",
  "vendor": "1X Technologies",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/02/Humanoidguide_Neo-Gamma_wm.webp",
  "product_link": "https://humanoid.guide/product/neo-gamma/",
  "website": "https://www.1x.tech",
  "country": "US",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "165",
  "weight_kg": "35",
  "payload_kg": "15",
  "dof_overall": "25",
  "runtime_hours": null
 },
 {
  "name": "Alice",
  "vendor": "AEI Robot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/Alice-by-AeiROBOT.png",
  "product_link": "https://humanoid.guide/product/alice/",
  "website": "https://arobot4all.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "NVIDIA Jetson Orin-class system",
  "markets": "Research institutions, robotics labs, AI development, demonstrations",
  "llm": "Likely via cloud API (OpenAI, Alibaba Qwen, Baidu, etc.)",
  "height_cm": "157",
  "weight_kg": "50",
  "payload_kg": "10",
  "dof_overall": "31",
  "runtime_hours": "1.5"
 },
 {
  "name": "Alice M1",
  "vendor": "AEI Robot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Alice-M1-humanoid-robot-by-Aei-Robot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/alice-m1/",
  "website": "https://arobot4all.com/",
  "country": "South Korea",
  "status": "In Production / Industrial Deployment",
  "compute": "NVIDIA AGX Orin (AFE-R360)",
  "markets": "Construction, Manufacturing, Shipbuilding",
  "llm": "Supported (Via ROS2/AI API)",
  "height_cm": "130–180",
  "weight_kg": "97",
  "payload_kg": "8",
  "dof_overall": "31",
  "runtime_hours": "~1.5–2"
 },
 {
  "name": "A2",
  "vendor": "AgiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_Agibot_A2_wm.webp",
  "product_link": "https://humanoid.guide/product/a2/",
  "website": "https://www.agibot.com/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "170",
  "weight_kg": "60",
  "payload_kg": "10",
  "dof_overall": "20",
  "runtime_hours": "3"
 },
 {
  "name": "A2 Max",
  "vendor": "AgiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_Agibot_A2_Max_wm.webp",
  "product_link": "https://humanoid.guide/product/a2-max/",
  "website": "https://www.agibot.com/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "178",
  "weight_kg": "85",
  "payload_kg": "10",
  "dof_overall": "25",
  "runtime_hours": "4"
 },
 {
  "name": "AGIBOT A2-W",
  "vendor": "AgiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/AGIBOT-A2-W-humanoid-robot-by-Agibot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/agibot-a2-w/",
  "website": "https://www.agibot.com",
  "country": "China",
  "status": "Limited production / pilot deployments",
  "compute": null,
  "markets": "Industrial automation, logistics, Manufacturing, research labs",
  "llm": "Supports embodied AI and potential LLM integration",
  "height_cm": "163",
  "weight_kg": "230",
  "payload_kg": "12",
  "dof_overall": "22",
  "runtime_hours": "5"
 },
 {
  "name": "AGIBOT A3",
  "vendor": "AgiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Expedition-A3-humanoid-robot-by-Agibot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/agibot-a3/",
  "website": "https://www.agibot.com",
  "country": "China",
  "status": "In production",
  "compute": "2 × Rockchip RK3588 (head HDU + torso MDU)",
  "markets": "Commercial performance, guided tours and retail, interactive entertainment, research and education",
  "llm": "LinkSoul platform for persona, voice, knowledge base and skills. End-to-end voice interaction, no wake word",
  "height_cm": "173",
  "weight_kg": "55",
  "payload_kg": "10",
  "dof_overall": "31",
  "runtime_hours": "10"
 },
 {
  "name": "AGIBOT G1",
  "vendor": "AgiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/AGIBOT-G1-humanoid-robot-by-Agibot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/agibot-g1/",
  "website": "https://www.agibot.com",
  "country": "China",
  "status": "Limited production / pilot deployments",
  "compute": "Jetson AGX Orin 64GB",
  "markets": "embodied AI development, Industrial, Manufacturing, Robotics research",
  "llm": "Supports embodied AI and potential LLM integration",
  "height_cm": "130–180",
  "weight_kg": "150",
  "payload_kg": "12",
  "dof_overall": "26",
  "runtime_hours": "4"
 },
 {
  "name": "AgiBot X2",
  "vendor": "AgiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Lingxi-X2-by-AgiBot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/agibot-x2/",
  "website": "https://www.agibot.com/products/X2",
  "country": "China",
  "status": "In production",
  "compute": "Base: RK3588 ×2; Ultra: RK3588 ×2 + optional NVIDIA Orin NX 157 TOPS",
  "markets": "Elderly-care, Entertainment, Home service, Light industrial assistance, Public interaction, Security",
  "llm": "AI-driven decision making, uses a foundation model (GO-1) for general intelligence",
  "height_cm": "130",
  "weight_kg": "35–37",
  "payload_kg": "3",
  "dof_overall": "27–31",
  "runtime_hours": "~2"
 },
 {
  "name": "G2 Genie",
  "vendor": "AgiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/10/humanoid_Agibot_G2_Genie.webp",
  "product_link": "https://humanoid.guide/product/g2-genie/",
  "website": "https://www.agibot.com",
  "country": "China",
  "status": "Prototype",
  "compute": "NVIDIA-based local AI compute (exact SKU N/D); ~200 TOPS stated",
  "markets": "Industries, logistics, Research & education",
  "llm": "WorkGPT/Genie multimodal mission-level model; VLM-enhanced.",
  "height_cm": "175",
  "weight_kg": "55",
  "payload_kg": "5",
  "dof_overall": null,
  "runtime_hours": null
 },
 {
  "name": "G2 Max",
  "vendor": "AgiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/Genie-G2-Max-humanoid-robot-by-AgiBot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/g2-max/",
  "website": "https://www.agibot.com/",
  "country": "China",
  "status": "In production",
  "compute": "NVIDIA Jetson Thor T5000 (~2, 070 TFLOPS FP4) + Rhino R1 (~500 TOPS)",
  "markets": "Industrial, logistics, Manufacturing",
  "llm": "Yes — runs VLA and LLM models on-device; LLM + RAG knowledge base for role switching",
  "height_cm": "179",
  "weight_kg": "185",
  "payload_kg": "20",
  "dof_overall": "50",
  "runtime_hours": "4"
 },
 {
  "name": "QUESTER1 (Q1)",
  "vendor": "AgiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/QUESTER1-Q1-humanoid-robot-by-AGIBOT-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/quester1-q1/",
  "website": "https://www.agibot.com",
  "country": "China",
  "status": "Prototype",
  "compute": "Embedded CPU + small AI accelerator",
  "markets": "AI research, education",
  "llm": "Possible via external system integration",
  "height_cm": "79",
  "weight_kg": "~20–30",
  "payload_kg": "4",
  "dof_overall": "~24–32",
  "runtime_hours": "3"
 },
 {
  "name": "RAISE A1",
  "vendor": "AgiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/08/humanoid_Agibot_Raise_A1.webp",
  "product_link": "https://humanoid.guide/product/raise-a1/",
  "website": "https://www.agibot.com",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Industries, Lgistics., Manufacturing",
  "llm": "WorkGPT",
  "height_cm": "175",
  "weight_kg": "55",
  "payload_kg": "5",
  "dof_overall": "49",
  "runtime_hours": "2"
 },
 {
  "name": "Agile One",
  "vendor": "Agile Robots SE",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/humanoid_Agile_One_Agile_Robots.webp",
  "product_link": "https://humanoid.guide/product/agile-one/",
  "website": "https://www.agile-robots.com/",
  "country": "Germany",
  "status": "Prototype",
  "compute": null,
  "markets": "logistics, Manufacturing",
  "llm": "Uses Robotic Foundation Models trained on large industrial datasets; voice / natural-language interaction is supported, but no specific general-purpose LLM is named.",
  "height_cm": "174",
  "weight_kg": "69",
  "payload_kg": "20",
  "dof_overall": "40",
  "runtime_hours": "3"
 },
 {
  "name": "Digit",
  "vendor": "Agility Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_Digit_wm.webp",
  "product_link": "https://humanoid.guide/product/digit/",
  "website": "https://agilityrobotics.com/",
  "country": "US",
  "status": "In production",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "180",
  "weight_kg": "76",
  "payload_kg": "15.8",
  "dof_overall": "28",
  "runtime_hours": "1"
 },
 {
  "name": "AKINCI-5",
  "vendor": "AKINROBOTICS",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/AKINCI-5-humanoid-robot-by-AKINROBOTICS-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/akinci-5/",
  "website": "https://www.akinrobotics.com/",
  "country": "Turkey",
  "status": "Prototype",
  "compute": "AMD Ryzen™ 9 PRO 6950H",
  "markets": "Robotics R&D and automation industry",
  "llm": "Custom in-house LLM",
  "height_cm": "129",
  "weight_kg": "42",
  "payload_kg": "2",
  "dof_overall": "19",
  "runtime_hours": "1"
 },
 {
  "name": "Abi",
  "vendor": "Andromeda Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/Abi-humanoid-robot-by-Andromeda-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/abi/",
  "website": "https://andromedarobotics.ai/",
  "country": "Australia",
  "status": "In production",
  "compute": "Likely ARM-based CPU + edge AI accelerator",
  "markets": "education, healthcare, Hospitality, retail",
  "llm": "Yes",
  "height_cm": "120",
  "weight_kg": "50",
  "payload_kg": "4",
  "dof_overall": "12",
  "runtime_hours": "2"
 },
 {
  "name": "Apollo 2",
  "vendor": "Apptronik",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/Apollo-2-humanoid-robot-by-Apptronik-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/apollo-2/",
  "website": "https://apptronik.com/",
  "country": "US",
  "status": "Prototype",
  "compute": null,
  "markets": "logistics, Manufacturing, retail",
  "llm": "Yes, partnership with Google DeepMind / Gemini Robotics foundation models",
  "height_cm": "173",
  "weight_kg": "75",
  "payload_kg": "25",
  "dof_overall": "35",
  "runtime_hours": "4"
 },
 {
  "name": "Astra",
  "vendor": "Apptronik",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/Astra-humanoid-robot-by-Apptronik-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/astra/",
  "website": "https://apptronik.com/",
  "country": "US",
  "status": "Prototype",
  "compute": "Likely NVIDIA-based edge AI (Jetson class, estimated)",
  "markets": "Interactive service, Manufacturing",
  "llm": "Possible (via external AI stack)",
  "height_cm": "~100–140",
  "weight_kg": "~25–40",
  "payload_kg": "10",
  "dof_overall": "24",
  "runtime_hours": "2"
 },
 {
  "name": "QDH",
  "vendor": "Apptronik",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/QDH-humanoid-robot-by-Apptronik-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/qdh/",
  "website": "https://apptronik.com/",
  "country": "US",
  "status": "Prototype",
  "compute": null,
  "markets": "logistics, Manufacturing, Research",
  "llm": "Possible (via external AI stack)",
  "height_cm": "~165",
  "weight_kg": "~60–70",
  "payload_kg": "10",
  "dof_overall": "14",
  "runtime_hours": "2"
 },
 {
  "name": "AIDOL",
  "vendor": "Artificial Intelligence Dynamic Organism Lab",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/humanoid_AIDOL-1.webp",
  "product_link": "https://humanoid.guide/product/aidol/",
  "website": "https://aidoltech.ru/",
  "country": "Russia",
  "status": "Prototype",
  "compute": "Computing module based on a graphics processor",
  "markets": "Industrial automation, logistics",
  "llm": "Local, context-aware dialogue; proprietary system, no named LLM announced",
  "height_cm": "186",
  "weight_kg": "95",
  "payload_kg": "10",
  "dof_overall": "67",
  "runtime_hours": "6"
 },
 {
  "name": "Astribot S1",
  "vendor": "Astribot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/03/Astribot-S1-humanoid-robot-by-Noble-Machines.webp",
  "product_link": "https://humanoid.guide/product/astribot-s1/",
  "website": "https://www.astribot.com/en/product",
  "country": "China",
  "status": "In production",
  "compute": null,
  "markets": "AI training, logistics, Research, Service automation",
  "llm": "likely compatible with AI/LLM systems",
  "height_cm": "170",
  "weight_kg": "80",
  "payload_kg": "10",
  "dof_overall": "23",
  "runtime_hours": "4–6"
 },
 {
  "name": "Astribot T1",
  "vendor": "Astribot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/Astribot-T1-humanoid-robot-by-Astribot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/astribot-t1/",
  "website": "https://www.astribot.com/en/product",
  "country": "China",
  "status": "In production",
  "compute": null,
  "markets": "Commercial Service, Education & research, Home service, Industrial",
  "llm": null,
  "height_cm": "155",
  "weight_kg": "66",
  "payload_kg": "10",
  "dof_overall": "23",
  "runtime_hours": "4–6"
 },
 {
  "name": "Galbot ET1",
  "vendor": "Beijing Galbot AI Co., Ltd.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/ET1-humanoid-robot-by-GalBot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/galbot-et1/",
  "website": "https://www.galbot.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "NVIDIA Jetson Thor",
  "markets": "Automotive Industries, Industrial automation, Manufacturing",
  "llm": "Yes — Galbot AstraBrain (vision-language-action embodied model)",
  "height_cm": "173",
  "weight_kg": "65",
  "payload_kg": "15",
  "dof_overall": "48",
  "runtime_hours": "2"
 },
 {
  "name": "Galbot S1",
  "vendor": "Beijing Galbot AI Co., Ltd.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Galbot-S1-humanoid-robot-Galbot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/galbot-s1/",
  "website": "https://www.galbot.com/",
  "country": "China",
  "status": "In production",
  "compute": "NVIDIA AGX Orin 64GB 275TOPS",
  "markets": "Industrial automation, Manufacturing",
  "llm": null,
  "height_cm": "179",
  "weight_kg": "320",
  "payload_kg": "30",
  "dof_overall": null,
  "runtime_hours": "8"
 },
 {
  "name": "Booster T1",
  "vendor": "Booster Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_Booster_T1_wm.webp",
  "product_link": "https://humanoid.guide/product/booster-t1/",
  "website": "https://www.boosterobotics.com/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "118",
  "weight_kg": "30",
  "payload_kg": "5",
  "dof_overall": "23",
  "runtime_hours": "1.5"
 },
 {
  "name": "Booster T2",
  "vendor": "Booster Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/Booster-T2-humanoid-robot-by-Booster-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/booster-t2/",
  "website": "http://booster.tech/",
  "country": "China",
  "status": "In production",
  "compute": "Thor T5000 compute platform",
  "markets": "Education, research labs, competitive robotics, Research",
  "llm": null,
  "height_cm": "140",
  "weight_kg": "43",
  "payload_kg": "10",
  "dof_overall": "31",
  "runtime_hours": "2"
 },
 {
  "name": "K1",
  "vendor": "Booster Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/K1-humanoid-robot-by-Booster-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/k1/",
  "website": "http://booster.tech/",
  "country": "China",
  "status": "In production",
  "compute": "48(Dense)/117/200 TOPS",
  "markets": "Education, research labs, competitive robotics",
  "llm": "Doubao LLM",
  "height_cm": "95",
  "weight_kg": "19.5",
  "payload_kg": "3",
  "dof_overall": "22",
  "runtime_hours": "2"
 },
 {
  "name": "Borg 01",
  "vendor": "Borg Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/01/Humanoidguide_borg_wm.webp",
  "product_link": "https://humanoid.guide/product/borg-01/",
  "website": "https://www.borgrobotic.com/",
  "country": "US",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "173",
  "weight_kg": "62",
  "payload_kg": "12",
  "dof_overall": "23",
  "runtime_hours": "6"
 },
 {
  "name": "DexBot",
  "vendor": "BOSHIAC (Harbin, China)",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/DexBot-humanoid-robot-by-Boshiac-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/dexbot/",
  "website": "https://en.boshi.cn/",
  "country": "China",
  "status": "Prototype",
  "compute": "Assumed onboard compute + optional edge AI",
  "markets": "Industrial automation, Industrial logistics, Manufacturing",
  "llm": "Possible via external system integration",
  "height_cm": "160–175",
  "weight_kg": "80",
  "payload_kg": "15",
  "dof_overall": null,
  "runtime_hours": "3"
 },
 {
  "name": "Atlas",
  "vendor": "Boston Dynamics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/Atlas-humanoid-robot-by-Boston-Dynamics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/atlas/",
  "website": "https://bostondynamics.com/",
  "country": "US",
  "status": "Early production / limited release",
  "compute": "Not publicly specified (custom robot compute likely). Assumed advanced embedded robotics processors.",
  "markets": "Industrial automation, logistics, Manufacturing",
  "llm": "Not officially confirmed; partnerships with DeepMind suggest future AI integration",
  "height_cm": "190",
  "weight_kg": "90",
  "payload_kg": "30",
  "dof_overall": "56",
  "runtime_hours": "~4"
 },
 {
  "name": "Yogi",
  "vendor": "Cartwheel Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/Yogi-by-Cartwheel-Robotics-1.webp",
  "product_link": "https://humanoid.guide/product/yogi/",
  "website": "https://www.cartwheelrobotics.com/",
  "country": "US",
  "status": "Prototype",
  "compute": "Edge AI module with NVIDIA Jetson-class GPU",
  "markets": "Workplace assistance, light logistics, education",
  "llm": "Yes",
  "height_cm": "150",
  "weight_kg": "47",
  "payload_kg": "15",
  "dof_overall": "36",
  "runtime_hours": "3"
 },
 {
  "name": "CASBOT 02",
  "vendor": "CASBOT / Beijing Zhongke Huiling Robotics Technology Co., Ltd.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/CASBOT-02-humanoid-robot-by-CASBOT-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/casbot-02/",
  "website": "https://casbot.tech/",
  "country": "China",
  "status": "Early commercial / production with lead times (subject to availability)",
  "compute": "NVIDIA Orin AGX + RK3588 (275 TOPS compute)",
  "markets": "education, exhibitions, Interactive service, retail",
  "llm": "Possible via ROS and external AI",
  "height_cm": "163",
  "weight_kg": "50",
  "payload_kg": "4",
  "dof_overall": "25",
  "runtime_hours": "~1.5–2"
 },
 {
  "name": "CASBOT W1",
  "vendor": "CASBOT / Beijing Zhongke Huiling Robotics Technology Co., Ltd.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/CASBOT-W1-humanoid-robot-by-CASBOT-humanoid-guide-1.webp",
  "product_link": "https://humanoid.guide/product/casbot-w1/",
  "website": "https://casbot.tech/",
  "country": "China",
  "status": "In production",
  "compute": "Industrial PC (i9 CPU + NVIDIA 4060 GPU)",
  "markets": "Industrial automation, logistics, Research, retail",
  "llm": "Not explicitly published, but VLA-style instruction models are referenced in coverage",
  "height_cm": "112–210",
  "weight_kg": "~260",
  "payload_kg": "10",
  "dof_overall": "20",
  "runtime_hours": "~4–5"
 },
 {
  "name": "CASIVIBOT",
  "vendor": "CasiVision",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/CASIVIBOT-by-CasiVision-humanoid-guide-1.webp",
  "product_link": "https://humanoid.guide/product/casivibot/",
  "website": "https://en.zhongkehuiyuan.com/",
  "country": "China",
  "status": "In production",
  "compute": "Industrial CPU + embedded GPU (likely NVIDIA Jetson class)",
  "markets": "healthcare, Hospitality, Industrial & commercial service, research labs",
  "llm": null,
  "height_cm": "140",
  "weight_kg": "55",
  "payload_kg": "10",
  "dof_overall": "14",
  "runtime_hours": "8"
 },
 {
  "name": "Clone Alpha",
  "vendor": "Clone Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/01/Humanoidguide_clone_wm.webp",
  "product_link": "https://humanoid.guide/product/clone-alpha/",
  "website": "http://www.clonerobotics.com",
  "country": "Poland",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "170",
  "weight_kg": "60",
  "payload_kg": "20",
  "dof_overall": "164",
  "runtime_hours": "1.5"
 },
 {
  "name": "Orca",
  "vendor": "Cyan Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/Orca-by-Cyan-Robotics-1.webp",
  "product_link": "https://humanoid.guide/product/orca/",
  "website": null,
  "country": "China",
  "status": "Prototype",
  "compute": "Industrial ARM CPU + onboard GPU module",
  "markets": "automation R&D, education, exhibitions, research labs, universities",
  "llm": "External cloud connection possible; not native",
  "height_cm": "160",
  "weight_kg": "50",
  "payload_kg": "9",
  "dof_overall": "40",
  "runtime_hours": "2"
 },
 {
  "name": "DR02",
  "vendor": "Deep Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/10/DR02-humanoid-robot-by-DEEP-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/dr02/",
  "website": "https://www.deeprobotics.cn/",
  "country": "China",
  "status": "In production",
  "compute": "NVIDIA Jetson AGX Orin class, 275 TOPS",
  "markets": "Industries, inspection, logistics, Research & education",
  "llm": "Yes",
  "height_cm": "175",
  "weight_kg": "65",
  "payload_kg": "20",
  "dof_overall": null,
  "runtime_hours": "2"
 },
 {
  "name": "W1 Pro",
  "vendor": "DexForce Technology Co., Ltd.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/W1-Pro-humanoid-robot-by-DexForce-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/w1-pro/",
  "website": "https://en.dexforce.com/",
  "country": "China",
  "status": "Production / business-ready (offered with delivery lead time)",
  "compute": "≥ 300 TOPS dual-PC/AI processing architecture",
  "markets": "Industrial automation, logistics, manufacturing inspection, Service",
  "llm": "Possible via ROS and cloud teleop",
  "height_cm": "163",
  "weight_kg": "110",
  "payload_kg": "10",
  "dof_overall": "34",
  "runtime_hours": "8"
 },
 {
  "name": "Vega",
  "vendor": "Dexmate",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/Humanoidguide_Vega_wm.webp",
  "product_link": "https://humanoid.guide/product/vega/",
  "website": "http://dexmate.ai",
  "country": "US",
  "status": "In production",
  "compute": "Intel x86, Nvidia Jetson",
  "markets": "Industrial automation, R&D",
  "llm": "Yes",
  "height_cm": "171",
  "weight_kg": "135",
  "payload_kg": "15",
  "dof_overall": "36",
  "runtime_hours": "20"
 },
 {
  "name": "Nezha P01",
  "vendor": "Digit Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Nezha-P01-humanoid-robot-by-Digit-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/nezha-p01/",
  "website": "https://www.digit.com.cn",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Research, education, AI labs",
  "llm": "Possible via external AI integration",
  "height_cm": "145",
  "weight_kg": "65",
  "payload_kg": "1",
  "dof_overall": "54",
  "runtime_hours": "10"
 },
 {
  "name": "Xialan S0",
  "vendor": "Digit Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Xialan-S0-humanoid-robot-by-Digit-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/xialan-s0/",
  "website": "https://www.digit.com.cn",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "academic institutions, embodied AI development, Robotics research",
  "llm": "Possible via external AI integration",
  "height_cm": "169",
  "weight_kg": null,
  "payload_kg": "8",
  "dof_overall": "40+",
  "runtime_hours": "2"
 },
 {
  "name": "XiaQi",
  "vendor": "Digit Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/XiaQi-X02-humanoid-robot-by-Digit-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/xiaqi/",
  "website": "https://www.digit.com.cn",
  "country": "China",
  "status": "Production platform for commercial and exhibition deployment",
  "compute": "Embedded high-performance AI compute platform",
  "markets": "Exhibition guidance, marketing service, public demonstrations, reception",
  "llm": "Possible via external AI integration",
  "height_cm": "169",
  "weight_kg": "69",
  "payload_kg": "2",
  "dof_overall": "40+",
  "runtime_hours": "2"
 },
 {
  "name": "Atom Max",
  "vendor": "DOBOT Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/Atom-by-Dobot-Robotcs.webp",
  "product_link": "https://humanoid.guide/product/atom-max/",
  "website": "https://www.dobot-robots.com",
  "country": "China",
  "status": "Prototype",
  "compute": "Intel i9 + Graphics card with 16GB 256-bit GDDR6",
  "markets": "Research labs, robotics education, teleoperation development, demonstration projects",
  "llm": null,
  "height_cm": "170",
  "weight_kg": "55",
  "payload_kg": "8",
  "dof_overall": "40–45",
  "runtime_hours": "3"
 },
 {
  "name": "Cinnamon 1",
  "vendor": "Donut Robotics Co., Ltd.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/Cinnamon-1-humanoid-robot-Donut-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/cinnamon-1/",
  "website": "https://www.donutrobotics.com/en",
  "country": "Japan",
  "status": "Prototype",
  "compute": "Advanced onboard AI computing",
  "markets": "Construction, Industrial automation, Security, Service",
  "llm": "Likely AI language/vision integration for VLA system",
  "height_cm": "~160–180",
  "weight_kg": "~60–90",
  "payload_kg": "6",
  "dof_overall": "~20–30+",
  "runtime_hours": "2"
 },
 {
  "name": "Duatic Alpha",
  "vendor": "Duatic",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/03/Duatic-Alpha-humanoid-robot-by-Duatic-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/duatic-alpha/",
  "website": "https://www.duatic.com/",
  "country": "Switzerland",
  "status": "Prototype",
  "compute": "NVIDIA Jetson AGX",
  "markets": "Industrial",
  "llm": "No",
  "height_cm": "175",
  "weight_kg": "90",
  "payload_kg": "30",
  "dof_overall": "19",
  "runtime_hours": "8"
 },
 {
  "name": "SkyWalker 2",
  "vendor": "EIR Technology",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/SkyWalker-2-by-EIR-Technology-2.webp",
  "product_link": "https://humanoid.guide/product/skywalker-2/",
  "website": "https://www.eir.com.cn/",
  "country": "China",
  "status": "Production-ready prototype / early commercial units",
  "compute": "Likely onboard high-performance embedded compute + optional cloud compute",
  "markets": "Manufacturing, inspection, elder care, intelligent services",
  "llm": "Yes",
  "height_cm": "165",
  "weight_kg": "55",
  "payload_kg": "15",
  "dof_overall": "55",
  "runtime_hours": "3"
 },
 {
  "name": "AstroD. AD-01",
  "vendor": "Elu.AI",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/10/Humanoidguide_Figure1_wm-copy.webp",
  "product_link": "https://humanoid.guide/product/astrodroid-ad-01/",
  "website": "http://www.elu-ai.com",
  "country": "China",
  "status": "Prototype",
  "compute": "NVIDIA Jetson AGX Orin 64GB",
  "markets": "Industries, logistics, Manufacturing, Research & education",
  "llm": "Cloud-edge collaborative architecture, Integrated with Hyper-VLA Multimodal Model, Natural language understanding and instruction following, Proprietary vision-language-action model, Real-time multimodal reasoning, Yes",
  "height_cm": "170",
  "weight_kg": "120",
  "payload_kg": "3",
  "dof_overall": null,
  "runtime_hours": "2"
 },
 {
  "name": "Mirokaï",
  "vendor": "Enchanted Tools",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/06/Humanoidguide_The_Mirokai_Enchanted_Tools_.webp",
  "product_link": "https://humanoid.guide/product/mirokai/",
  "website": "https://enchanted.tools/",
  "country": "France",
  "status": "Prototype",
  "compute": "2",
  "markets": "Social environments",
  "llm": "–",
  "height_cm": "123",
  "weight_kg": "29",
  "payload_kg": "1.5",
  "dof_overall": "26",
  "runtime_hours": "4"
 },
 {
  "name": "PM01",
  "vendor": "EngineAI Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/02/Humanoidguide_PM01_wm.webp",
  "product_link": "https://humanoid.guide/product/pm01/",
  "website": "https://www.engineai.com.cn/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "138",
  "weight_kg": "40",
  "payload_kg": "15",
  "dof_overall": "24",
  "runtime_hours": "2"
 },
 {
  "name": "SAO2",
  "vendor": "EngineAI Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/08/humanoid_EngineAI_SAO2.webp",
  "product_link": "https://humanoid.guide/product/sao2/",
  "website": "https://www.engineai.com.cn/",
  "country": "China",
  "status": "In production",
  "compute": "NVIDIA and Intel dual-core processors",
  "markets": null,
  "llm": "Yes",
  "height_cm": "125",
  "weight_kg": "25",
  "payload_kg": "5",
  "dof_overall": "28",
  "runtime_hours": "4"
 },
 {
  "name": "T800",
  "vendor": "EngineAI Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Grey-T800-by-EngineAI.webp",
  "product_link": "https://humanoid.guide/product/t800/",
  "website": "https://www.engineai.com.cn/",
  "country": "US",
  "status": "Prototype",
  "compute": "Industrial embedded computer, NVIDIA Orin-class (assumed)",
  "markets": "Industrial automation, Industrial inspection, manipulation, reality-capture & logistics, Industrial R&D, research labs",
  "llm": "Supported via external cloud APIs",
  "height_cm": "173",
  "weight_kg": "60",
  "payload_kg": "20",
  "dof_overall": "29",
  "runtime_hours": "2"
 },
 {
  "name": "FF Futurist",
  "vendor": "Faraday Future Intelligent Electric Inc.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Futurist-humanoid-robot-by-Faraday-Future-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/futurist/",
  "website": "https://robotics.ff.com/us/",
  "country": "US",
  "status": "Production-ready prototype / early commercial units",
  "compute": "NVIDIA Jetson Orin / 200 TOPS",
  "markets": "customer interaction, Professional service, workplace assistance",
  "llm": "AI language capabilities via onboard systems (supports ~50 languages)",
  "height_cm": "169",
  "weight_kg": "69",
  "payload_kg": "15",
  "dof_overall": "40",
  "runtime_hours": "3"
 },
 {
  "name": "FF Master",
  "vendor": "Faraday Future Intelligent Electric Inc.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Master-humanoid-robot-by-Faraday-Future-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/master/",
  "website": "https://robotics.ff.com/us/",
  "country": "US",
  "status": "Production-ready prototype / early commercial units",
  "compute": "Nvidia Jetson Orin NX / 157 TOPS",
  "markets": "education, home assistant, interaction scenarios",
  "llm": "Adaptive AI dialogue and learning stack",
  "height_cm": "131",
  "weight_kg": "39",
  "payload_kg": "5",
  "dof_overall": "30",
  "runtime_hours": "2"
 },
 {
  "name": "Sprout",
  "vendor": "Fauna Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Sprout-humanoid-robot-Fauna-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/sprout/",
  "website": "https://faunarobotics.com/",
  "country": "US",
  "status": "In production",
  "compute": "NVIDIA Jetson AGX Orin 64 GB",
  "markets": "Development, education, Research, Service",
  "llm": "Supports developer-integrated models",
  "height_cm": "107",
  "weight_kg": "22.7",
  "payload_kg": "2",
  "dof_overall": "29",
  "runtime_hours": "~3–3.5"
 },
 {
  "name": "Figure 03",
  "vendor": "Figure AI",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/10/Humanoidguide_Figure3_wm-2.webp",
  "product_link": "https://humanoid.guide/product/figure-03/",
  "website": "https://www.figure.ai/",
  "country": "US",
  "status": "Prototype",
  "compute": "Helix runs entirely on‑board on dual low‑power embedded GPUs",
  "markets": "Home service, Industries",
  "llm": "Helix uses an open‑source, open‑weight VLM for high‑level reasoning",
  "height_cm": "168",
  "weight_kg": "60",
  "payload_kg": "20",
  "dof_overall": "30",
  "runtime_hours": "5"
 },
 {
  "name": "AICO 2",
  "vendor": "Flexiv Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/AICO-2-humanoid-robot-by-Flexiv-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/aico-2/",
  "website": "https://flexiv.com/",
  "country": "US",
  "status": "In production",
  "compute": null,
  "markets": "Industrial Manufacturing, logistics, Research",
  "llm": "Not native; possible via RDK/SDK integration",
  "height_cm": "160",
  "weight_kg": "281",
  "payload_kg": "8",
  "dof_overall": "14",
  "runtime_hours": "6"
 },
 {
  "name": "MICO",
  "vendor": "Flexiv Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/MICO-humanoid-robot-by-Flexiv-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/mico/",
  "website": "https://flexiv.com/",
  "country": "US",
  "status": "In production",
  "compute": null,
  "markets": "Industrial Manufacturing, logistics, Research",
  "llm": "Not native; possible via RDK/SDK integration",
  "height_cm": "150",
  "weight_kg": "79",
  "payload_kg": "10",
  "dof_overall": "14",
  "runtime_hours": null
 },
 {
  "name": "Phantom MK1",
  "vendor": "Foundation",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/09/humanoid_guide_Phantom_MK1_Foundation.webp",
  "product_link": "https://humanoid.guide/product/phantom-mk1/",
  "website": "http://www.foundation.bot",
  "country": "US",
  "status": "Prototype",
  "compute": null,
  "markets": "defence, Industries",
  "llm": "Yes",
  "height_cm": "175",
  "weight_kg": "80",
  "payload_kg": "20",
  "dof_overall": "19",
  "runtime_hours": null
 },
 {
  "name": "GR-2",
  "vendor": "Fourier Intelligence",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_GR-2_wm.webp",
  "product_link": "https://humanoid.guide/product/gr-2/",
  "website": "https://www.fftai.com/products-gr2",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "175",
  "weight_kg": "65",
  "payload_kg": "3",
  "dof_overall": "53",
  "runtime_hours": "2"
 },
 {
  "name": "GR-3",
  "vendor": "Fourier Intelligence",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/Fourier-GR-3-humanoid-robot-by-Fourier-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/fourier-gr-3/",
  "website": "https://www.fftai.com/",
  "country": "China",
  "status": "In production",
  "compute": null,
  "markets": "Companion robotics, Education & research, Healthcare & assisted living, Public service & hospitality",
  "llm": "Yes",
  "height_cm": "165",
  "weight_kg": "71",
  "payload_kg": "15",
  "dof_overall": "55",
  "runtime_hours": "3"
 },
 {
  "name": "Futuring 2",
  "vendor": "Futuring Robot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/Futuring-2-humanoid-robot-by-Futuring-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/futuring-2/",
  "website": "https://futuringrobot.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "AI edge computing unit (likely NVIDIA-based or equivalent)",
  "markets": "Companion robotics, Education & research, Healthcare & assisted living, Public service & hospitality",
  "llm": "Likely supported (cloud or edge AI integration)",
  "height_cm": "~150–160",
  "weight_kg": "70",
  "payload_kg": "6",
  "dof_overall": "26",
  "runtime_hours": "3"
 },
 {
  "name": "Kengo",
  "vendor": "Galaxea Dynamics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/Kengo-humanoid-robot-by-Galaxea-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/kengo/",
  "website": "https://galaxea-dynamics.com/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Commercial services, Everyday home life, Industrial Manufacturing",
  "llm": "Yes via Galaxea's \"embodied AI brain\" — VLA-style architecture",
  "height_cm": "170",
  "weight_kg": "65",
  "payload_kg": "20",
  "dof_overall": "32",
  "runtime_hours": null
 },
 {
  "name": "NEXO",
  "vendor": "Galaxea Dynamics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/09/NEXO-humanoid-robot-by-Galaxea-Dynamics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/nexo/",
  "website": "https://galaxea-dynamics.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "NVIDIA Jetson AGX Orin (200 TOPS)",
  "markets": "Commercial services, logistics, Manufacturing",
  "llm": "Galaxea's own embodied AI models (\"Galaxea Model\"), Yes",
  "height_cm": "168",
  "weight_kg": "85",
  "payload_kg": "20",
  "dof_overall": "30",
  "runtime_hours": "8"
 },
 {
  "name": "R1 PRO",
  "vendor": "Galaxea Dynamics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/R1-PRO-by-Galaxea-Dynamics.webp",
  "product_link": "https://humanoid.guide/product/r1-pro/",
  "website": "https://galaxea-dynamics.com/",
  "country": "China",
  "status": "In production",
  "compute": "NVIDIA Jetson AGX Orin 32 GB, 8-core CPU + 200 TOPS GPU",
  "markets": "Industrial automation, Industrial R&D, research labs, Warehouse & logistics pick‑/place",
  "llm": "External cloud connection possible; not native",
  "height_cm": "170",
  "weight_kg": "96",
  "payload_kg": "10",
  "dof_overall": "26",
  "runtime_hours": "3"
 },
 {
  "name": "GENE.01",
  "vendor": "Generative Bionics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/GENE.01-humanoid-robot-by-Generative-Bionics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/gene-01/",
  "website": "https://gbionics.ai/",
  "country": "Italy",
  "status": "(production expected Q4 2026), Prototype",
  "compute": "AMD leadership CPUs/GPUs + FPGA/edge processors",
  "markets": "automation, collaborative robotics, Industrial",
  "llm": "Possible via external API",
  "height_cm": "~170",
  "weight_kg": "~60–80",
  "payload_kg": "14",
  "dof_overall": "~40–60",
  "runtime_hours": "~3–5"
 },
 {
  "name": "Eno",
  "vendor": "Genesis AI",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/Eno-humanoid-robot-by-Genesis-AI-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/eno/",
  "website": "https://www.genesis.ai/",
  "country": "US",
  "status": "Prototype",
  "compute": null,
  "markets": "healthcare, Hospitality, laboratories, logistics, Manufacturing",
  "llm": "Yes, powered by GENE robotics foundation model",
  "height_cm": "170",
  "weight_kg": "120",
  "payload_kg": "12",
  "dof_overall": "40",
  "runtime_hours": "8"
 },
 {
  "name": "Maker H01",
  "vendor": "GigaAI",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Maker-H01-by-GigaAI-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/maker-h01/",
  "website": null,
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Home service, Hospitality, reception, Workplace assistance, light logistics, education",
  "llm": null,
  "height_cm": "160",
  "weight_kg": "64",
  "payload_kg": "8",
  "dof_overall": "28",
  "runtime_hours": "4"
 },
 {
  "name": "HIVA Haiwa",
  "vendor": "Haier",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/HIVA-Haiwa-by-Haier-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/hiva-haiwa/",
  "website": "https://www.haier.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "Embedded CPU + AI accelerator",
  "markets": "Consumer home use, Home assistance, Home service",
  "llm": "Possible via external system integration",
  "height_cm": "165",
  "weight_kg": "70",
  "payload_kg": "8",
  "dof_overall": "44",
  "runtime_hours": "1"
 },
 {
  "name": "AEON",
  "vendor": "Hexagon",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/08/humanoid_AEON_Hexagon.webp",
  "product_link": "https://humanoid.guide/product/aeon/",
  "website": "https://robotics.hexagon.com/product/",
  "country": "Sweden",
  "status": "Prototype",
  "compute": "NVIDIA IGX, Nvidia Jetson",
  "markets": "Industrial inspection, manipulation, reality-capture & logistics",
  "llm": "Hexagon explores fine-tuned Isaac GR00T foundation models for reasoning and policy learning",
  "height_cm": "165",
  "weight_kg": "60",
  "payload_kg": "15",
  "dof_overall": "34",
  "runtime_hours": "4"
 },
 {
  "name": "Friday",
  "vendor": "Holiday Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/humanoid_Friday_Holiday_Robotics.png",
  "product_link": "https://humanoid.guide/product/friday/",
  "website": "http://holiday-robotics.com",
  "country": null,
  "status": "Prototype",
  "compute": "NVIDIA Jetson Orin",
  "markets": "Manufacturing",
  "llm": "No",
  "height_cm": "173",
  "weight_kg": "115",
  "payload_kg": "20",
  "dof_overall": "63",
  "runtime_hours": "4"
 },
 {
  "name": "HONOR",
  "vendor": "HONOR Device Co., Ltd.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/HONOR-humanoid-robot-by-HONOR-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/honor/",
  "website": "https://www.hihonor.com",
  "country": "China",
  "status": "Prototype",
  "compute": "Assumed AI-optimized SoC with neural NPU",
  "markets": null,
  "llm": "Yes",
  "height_cm": "160",
  "weight_kg": "80",
  "payload_kg": "10",
  "dof_overall": "20",
  "runtime_hours": "2"
 },
 {
  "name": "HMND 01 Alpha",
  "vendor": "Humanoid.ai",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/HMND-01-Alpha-Bipedal-by-thehumanoid.ai-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/hmnd-01-alpha-bipedal/",
  "website": "https://thehumanoid.ai/",
  "country": "UK",
  "status": "Prototype",
  "compute": "Powered by NVIDIA processing (likely Jetson Orin AGX) and Intel i9",
  "markets": "Industrial, logistics, retail restocking, Warehouse",
  "llm": "Yes",
  "height_cm": "179",
  "weight_kg": "90",
  "payload_kg": "15",
  "dof_overall": "29",
  "runtime_hours": "3"
 },
 {
  "name": "TARA GEN1",
  "vendor": "iHub Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/06/humanoid_TARA_GEN1.webp",
  "product_link": "https://humanoid.guide/product/tara-gen1/",
  "website": "https://www.ihubrobotics.com/",
  "country": "India",
  "status": "In production",
  "compute": "1024 core NVIDIA Ampere",
  "markets": "Airport, banks, edutech, Industries, logistics",
  "llm": "LLama 3",
  "height_cm": "163",
  "weight_kg": "75",
  "payload_kg": "2",
  "dof_overall": "3",
  "runtime_hours": "8"
 },
 {
  "name": "pib.Pro",
  "vendor": "isento robotics GmbH",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/pib-pro-humanoid-robot-by-pib-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/pib-pro/",
  "website": "https://pib.rocks",
  "country": "Germany",
  "status": "In production",
  "compute": "Likely Raspberry Pi or similar modular compute (inferred from base pib)",
  "markets": "education, Research",
  "llm": "Not confirmed",
  "height_cm": "80",
  "weight_kg": null,
  "payload_kg": "4",
  "dof_overall": "20",
  "runtime_hours": "2"
 },
 {
  "name": "Jaka K1",
  "vendor": "JAKA Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/01/Humanoidguide_Jaka_K1.webp",
  "product_link": "https://humanoid.guide/product/jaka-k1/",
  "website": "https://www.jaka.com/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "165",
  "weight_kg": "40",
  "payload_kg": "8",
  "dof_overall": "18",
  "runtime_hours": "3"
 },
 {
  "name": "JAKA Kargo",
  "vendor": "JAKA Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/JAKA-Kargo-humanoid-robot-by-JAKA-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/jaka-kargo/",
  "website": "https://www.jaka.com",
  "country": "China",
  "status": "In production",
  "compute": "Intel Core i5 12th generation processor with 128 GB SSD",
  "markets": "Industrial manufacturing and logistics",
  "llm": null,
  "height_cm": "156.5",
  "weight_kg": "180",
  "payload_kg": "15",
  "dof_overall": "21",
  "runtime_hours": "4"
 },
 {
  "name": "JAKA π",
  "vendor": "JAKA Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/JAKA-π-humanoid-robot-by-JAKA-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/jaka-%cf%80/",
  "website": "https://www.jaka.com",
  "country": "China",
  "status": "In production",
  "compute": "integrated Intel Arc graphics rather than a discrete NVIDIA Jetson. JAKA calls this the \"Fusion Brain\" (a single chip handling both real-time motion control and AI inference), Intel Core Ultra 7 255H processor with 64 GB memory",
  "markets": "Higher education, new retail / new business, entertainment, and companion / elderly care",
  "llm": "Voice module included",
  "height_cm": "122",
  "weight_kg": "42",
  "payload_kg": "3",
  "dof_overall": "27",
  "runtime_hours": "2"
 },
 {
  "name": "Keenon XMAN‑R1",
  "vendor": "KEENON Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/06/Humanoidguide_Keenon_XMAN-R1.webp",
  "product_link": "https://humanoid.guide/product/keenon-xman-r1/",
  "website": "https://www.keenon.com/",
  "country": "China",
  "status": "In production",
  "compute": "–",
  "markets": "China",
  "llm": "–",
  "height_cm": "172",
  "weight_kg": "110",
  "payload_kg": "3",
  "dof_overall": "36",
  "runtime_hours": "3"
 },
 {
  "name": "K2 Bumblebee",
  "vendor": "Kepler Exploration Robot Co.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/K2-Bumblebee-by-Kepler-Robotics.png",
  "product_link": "https://humanoid.guide/product/k2-bumblebee/",
  "website": "https://www.gotokepler.com/home",
  "country": "China",
  "status": "Prototype",
  "compute": "Embedded ARM + small onboard GPU",
  "markets": "Research, education, AI labs",
  "llm": "External API",
  "height_cm": "175",
  "weight_kg": "75",
  "payload_kg": "9",
  "dof_overall": "28",
  "runtime_hours": "2"
 },
 {
  "name": "Kepler K2",
  "vendor": "Kepler Exploration Robot Co.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_Kepler_2_wm.webp",
  "product_link": "https://humanoid.guide/product/kepler-k2/",
  "website": "https://www.gotokepler.com/home",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "178",
  "weight_kg": "85",
  "payload_kg": "15",
  "dof_overall": "52",
  "runtime_hours": "3"
 },
 {
  "name": "KAI",
  "vendor": "KinetixAI",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/KAI-humanoid-robot-by-Kinetix-A-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/kai/",
  "website": "https://www.kinetixai.tech/en/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "household services, light industrial, Research",
  "llm": "Yes",
  "height_cm": "173",
  "weight_kg": "70",
  "payload_kg": "20",
  "dof_overall": "115",
  "runtime_hours": "4"
 },
 {
  "name": "Kinisi KR1",
  "vendor": "Kinisi Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/Humanoidguide_kinisi_.webp",
  "product_link": "https://humanoid.guide/product/kinisi-kr1/",
  "website": "https://www.kinisi.com/",
  "country": "US",
  "status": "Prototype",
  "compute": "Nvidia Jetson",
  "markets": "logistics, Warehouse",
  "llm": null,
  "height_cm": "162",
  "weight_kg": "100",
  "payload_kg": "20",
  "dof_overall": "21",
  "runtime_hours": "8"
 },
 {
  "name": "Kinisi 01",
  "vendor": "Kinisi Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/Humanoidguide_KINISIwm-copy.webp",
  "product_link": "https://humanoid.guide/product/kinisi-01/",
  "website": "https://www.kinisi.com/",
  "country": "US",
  "status": "Prototype",
  "compute": null,
  "markets": "retail restocking, Warehouse & logistics pick‑/place",
  "llm": null,
  "height_cm": null,
  "weight_kg": null,
  "payload_kg": "10",
  "dof_overall": null,
  "runtime_hours": "8"
 },
 {
  "name": "VB1-I",
  "vendor": "Lanxin Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/VB1-I-humanoid-robot-by-Lanxin-Robotics-humanoid-guide-1.webp",
  "product_link": "https://humanoid.guide/product/vb1-i/",
  "website": "https://www.lanxinrobotics.com/",
  "country": "China",
  "status": "In production",
  "compute": "Industrial PC with AI accelerator",
  "markets": "embodied AI, industrial testing, Research",
  "llm": "Possible via external integration",
  "height_cm": "~165",
  "weight_kg": "~60–70",
  "payload_kg": "10",
  "dof_overall": "~40–45",
  "runtime_hours": null
 },
 {
  "name": "VB2",
  "vendor": "Lanxin Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/VB2-humanoid-robot-by-Lanxin-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/vb2/",
  "website": "https://www.lanxinrobotics.com/",
  "country": "China",
  "status": "In production",
  "compute": "Industrial PC with AI accelerator",
  "markets": "embodied AI, Industrial research, logistics",
  "llm": "Possible via external integration",
  "height_cm": "~170",
  "weight_kg": "~65–75",
  "payload_kg": "12",
  "dof_overall": "~45–50",
  "runtime_hours": "~2–3"
 },
 {
  "name": "VersaBot VB-1",
  "vendor": "Lanxin Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/VersaBot-VB-1-by-Lanxin-Robotics-humanoid-guide-1.webp",
  "product_link": "https://humanoid.guide/product/versabot-vb-1/",
  "website": "https://www.lanxinrobotics.com/",
  "country": "China",
  "status": "Limited production / pilot deployments",
  "compute": "Industrial CPU + optional AI accelerator (assumed)",
  "markets": "applied humanoid R&D, Research & education",
  "llm": "Possible via external system integration",
  "height_cm": "165",
  "weight_kg": "75",
  "payload_kg": "15",
  "dof_overall": "38",
  "runtime_hours": "~3–5"
 },
 {
  "name": "Kuavo-5",
  "vendor": "Leju Robot (Suzhou Leju Robotics Co., Ltd.)",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Kuavo-5-by-Leju-Robot.webp",
  "product_link": "https://humanoid.guide/product/kuavo-5/",
  "website": "https://www.lejurobot.com/en",
  "country": "China",
  "status": "Prototype",
  "compute": "Assumed mid-range robotics compute platform",
  "markets": "Home assistance, Industrial automation, logistics, Research & education, research labs",
  "llm": "External AI ecosystem support / Control integration possible",
  "height_cm": "168",
  "weight_kg": "55",
  "payload_kg": "14",
  "dof_overall": "40",
  "runtime_hours": "7"
 },
 {
  "name": "Roban2",
  "vendor": "Leju Robot (Suzhou Leju Robotics Co., Ltd.)",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/Roban2-by-Leju-Robot.webp",
  "product_link": "https://humanoid.guide/product/roban-2/",
  "website": "https://www.lejurobot.com/en",
  "country": "China",
  "status": "Prototype",
  "compute": "ARM + embedded GPU",
  "markets": "demonstration platforms, education, research labs",
  "llm": "External cloud connection possible; not native",
  "height_cm": "145",
  "weight_kg": "40",
  "payload_kg": "9",
  "dof_overall": "40",
  "runtime_hours": "2"
 },
 {
  "name": "CLOiD",
  "vendor": "LG Electronics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/CLOiD-humanoid-robot-by-LG-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/cloid/",
  "website": "https://www.lg.com/",
  "country": "South Korea",
  "status": "Commercial Pilots / Early Production",
  "compute": "LG embedded processors (ARM-based)",
  "markets": "airports, Hospitality, offices, retail",
  "llm": "Possible via cloud services",
  "height_cm": "~120–130",
  "weight_kg": "~60–70",
  "payload_kg": "5",
  "dof_overall": "~10–15",
  "runtime_hours": "~8–10"
 },
 {
  "name": "KAPEX",
  "vendor": "LG Electronics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/KAPEX-by-LG-Electronics.webp",
  "product_link": "https://humanoid.guide/product/kapex/",
  "website": "https://www.lg.com/",
  "country": "South Korea",
  "status": "Prototype",
  "compute": "High-performance AI compute module (for EXAONE) — assume onboard GPU + CPU",
  "markets": "Home assistance, Industrial automation, logistics, Manufacturing, Research & education",
  "llm": "Yes — uses LG’s EXAONE VLM as core “robot brain”",
  "height_cm": "175",
  "weight_kg": "65",
  "payload_kg": "10",
  "dof_overall": "40–50",
  "runtime_hours": "3"
 },
 {
  "name": "LimX",
  "vendor": "Limx Dynamics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_LimX_wm.webp",
  "product_link": "https://humanoid.guide/product/limx/",
  "website": "https://www.limxdynamics.com/en",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "157",
  "weight_kg": "50",
  "payload_kg": "18",
  "dof_overall": "20",
  "runtime_hours": "3"
 },
 {
  "name": "LimX Oli",
  "vendor": "Limx Dynamics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/10/humanoid_.Oli_LimX-1.webp",
  "product_link": "https://humanoid.guide/product/limx-oli/",
  "website": "https://www.limxdynamics.com/",
  "country": "China",
  "status": "In production",
  "compute": "RK3588/8G/64G",
  "markets": "Global",
  "llm": "Yes",
  "height_cm": "165",
  "weight_kg": "55",
  "payload_kg": "3",
  "dof_overall": "43",
  "runtime_hours": "1.5"
 },
 {
  "name": "Luna",
  "vendor": "Limx Dynamics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/Luna-humanoid-robot-by-LimX-Dynamics-Humanoid.Guide_.webp",
  "product_link": "https://humanoid.guide/product/luna/",
  "website": "https://www.limxdynamics.com/en",
  "country": "China",
  "status": "Prototype",
  "compute": "High-performance onboard compute (likely NVIDIA-based, exact model not disclosed)",
  "markets": "Home assistance, Research, Service",
  "llm": "Yes (cloud-based AI integration possible)",
  "height_cm": "165",
  "weight_kg": "55",
  "payload_kg": "50",
  "dof_overall": "33",
  "runtime_hours": "5"
 },
 {
  "name": "LUS2",
  "vendor": "Lumos Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/LUS2-by-Lumos-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/lus2/",
  "website": "https://www.lumosbot.tech/",
  "country": "China",
  "status": "Early production / limited release",
  "compute": "Industrial CPU + optional GPU",
  "markets": "applied humanoid R&D, Research & education",
  "llm": "Possible via external system integration",
  "height_cm": "160",
  "weight_kg": "65",
  "payload_kg": "10",
  "dof_overall": "38",
  "runtime_hours": "3"
 },
 {
  "name": "NIX",
  "vendor": "Lumos Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/NIX-by-Lumos-Robotcs-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/nix/",
  "website": "https://lumosbot.tech",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Entertainment, Home service, Workplace assistance, light logistics, education",
  "llm": null,
  "height_cm": "80",
  "weight_kg": "20",
  "payload_kg": "1",
  "dof_overall": null,
  "runtime_hours": "1.5"
 },
 {
  "name": "MagicBot",
  "vendor": "MagicLab",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/02/Humanoidguide_MagicBot_wm.webp",
  "product_link": "https://humanoid.guide/product/magicbot/",
  "website": "https://www.magiclab.top/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "138",
  "weight_kg": "54",
  "payload_kg": "20",
  "dof_overall": "42",
  "runtime_hours": null
 },
 {
  "name": "MagicBot X1",
  "vendor": "MagicLab",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/MagicBot-X1-humanoid-robot-by-MagicLab-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/magicbot-x1/",
  "website": "https://www.magiclab.top/",
  "country": "China",
  "status": "In production",
  "compute": "High-performance compute module, ~100 TOPS-class AI processor",
  "markets": "Commercial services, healthcare, Home assistance, Industrial Manufacturing, logistics",
  "llm": "Yes — Magic-Mix foundational world model (embodied AI)",
  "height_cm": "170",
  "weight_kg": "65",
  "payload_kg": "20",
  "dof_overall": "42",
  "runtime_hours": "4"
 },
 {
  "name": "MagicBot Z1",
  "vendor": "MagicLab",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/Humanoidguide_MagicBotZ1.webp",
  "product_link": "https://humanoid.guide/product/magicbot-z1/",
  "website": "https://www.magiclab.top/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "education, home companionship scenarios",
  "llm": null,
  "height_cm": "140",
  "weight_kg": "40",
  "payload_kg": "10",
  "dof_overall": "49",
  "runtime_hours": null
 },
 {
  "name": "Matrix-1",
  "vendor": "Matrix Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/02/Humanoidguide_Matrix-1_wm-1.webp",
  "product_link": "https://humanoid.guide/product/matrix-1/",
  "website": "https://www.matrixrobotics.ai/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "180",
  "weight_kg": "67",
  "payload_kg": "15",
  "dof_overall": "55",
  "runtime_hours": "5"
 },
 {
  "name": "MATRIX-3",
  "vendor": "Matrix Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/Matrix3-humanoid-robot-Matrix-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/matrix-3/",
  "website": "https://matrixrobotics.ai/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Commercial robotics, logistics, Service",
  "llm": "Yes (zero-shot generalization with neural models)",
  "height_cm": "~160–180",
  "weight_kg": null,
  "payload_kg": "6",
  "dof_overall": "~30–45",
  "runtime_hours": null
 },
 {
  "name": "Asimov 2",
  "vendor": "MenloAI",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/Asimov-2-humanoid-robot-by-Menlo-AI-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/asimov-two/",
  "website": "https://menlo.ai/",
  "country": "Singapore",
  "status": "Prototype",
  "compute": "Raspberry Pi 5 (media/networking) + Radxa CM5 (motion control)",
  "markets": "Developers, Research & education, Robotics education",
  "llm": "Yes",
  "height_cm": "120",
  "weight_kg": "38",
  "payload_kg": "5",
  "dof_overall": "27",
  "runtime_hours": "2.5"
 },
 {
  "name": "MenteeBot",
  "vendor": "Mentee Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_MenteeBot_wm.webp",
  "product_link": "https://humanoid.guide/product/menteebot/",
  "website": "https://www.menteebot.com/",
  "country": "Israel",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "175",
  "weight_kg": "70",
  "payload_kg": "25",
  "dof_overall": "40",
  "runtime_hours": "3"
 },
 {
  "name": "MenteeBot V3",
  "vendor": "Mentee Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/02/Humanoidguide_Menteebot_V3.webp",
  "product_link": "https://humanoid.guide/product/menteebot-v3/",
  "website": "https://www.menteebot.com/",
  "country": "Israel",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "175",
  "weight_kg": "65",
  "payload_kg": "25",
  "dof_overall": "55",
  "runtime_hours": "4"
 },
 {
  "name": "MIRO",
  "vendor": "Midea",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/MIRO-by-Midea.webp",
  "product_link": "https://humanoid.guide/product/miro/",
  "website": "https://www.midea.com.cn/en",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Industrial automation",
  "llm": null,
  "height_cm": null,
  "weight_kg": null,
  "payload_kg": "8",
  "dof_overall": null,
  "runtime_hours": null
 },
 {
  "name": "MH3",
  "vendor": "Mirsee Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/05/Humanoidguide_MH3_Mirsee_Robotics.webp",
  "product_link": "https://humanoid.guide/product/mh3/",
  "website": "http://www.mirsee.com",
  "country": "Canada",
  "status": "In production",
  "compute": "NVIDIA",
  "markets": "Critical Infrastructure",
  "llm": "Various",
  "height_cm": "180",
  "weight_kg": "125",
  "payload_kg": "30",
  "dof_overall": "31",
  "runtime_hours": "10"
 },
 {
  "name": "L1",
  "vendor": "Moon Dynamics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/L1-humanoid-robot-by-Moon-Dynamics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/l1/",
  "website": "http://N/A",
  "country": "China",
  "status": "In production",
  "compute": null,
  "markets": "Industrial, logistics, Manufacturing, Warehouse",
  "llm": null,
  "height_cm": "165",
  "weight_kg": "60",
  "payload_kg": "25",
  "dof_overall": "18",
  "runtime_hours": "3"
 },
 {
  "name": "Spaceo M1",
  "vendor": "Muks Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/08/humanoid_Spaceo_M1.webp",
  "product_link": "https://humanoid.guide/product/spaceo-m1/",
  "website": "http://muksrobotics.com",
  "country": "India",
  "status": "In production",
  "compute": "Intel Core i5, NVIDIA",
  "markets": "healthcare, Hospitality, retail restocking",
  "llm": "Yes – on-device multimodal LLM for multilingual dialogu",
  "height_cm": "167",
  "weight_kg": "65",
  "payload_kg": "20",
  "dof_overall": "16",
  "runtime_hours": "4"
 },
 {
  "name": "Spaceo Pro",
  "vendor": "Muks Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/humanoid_Spaceo_Pro_MUKS.webp",
  "product_link": "https://humanoid.guide/product/spaceo-pro/",
  "website": "http://muksrobotics.com",
  "country": "India",
  "status": "In production",
  "compute": "Intel Core i5, NVIDIA",
  "markets": "Industrial automation",
  "llm": "FusionMax Omni-Modal AI",
  "height_cm": "167",
  "weight_kg": "65",
  "payload_kg": "5",
  "dof_overall": "20",
  "runtime_hours": "4"
 },
 {
  "name": "Ambidex",
  "vendor": "Naver Labs",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/01/Humanoidguide_AMBIDEX_wm.webp",
  "product_link": "https://humanoid.guide/product/ambidex/",
  "website": "https://www.naverlabs.com/ambidex",
  "country": "South Korea",
  "status": "In production",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "186",
  "weight_kg": null,
  "payload_kg": "6",
  "dof_overall": "47",
  "runtime_hours": "8"
 },
 {
  "name": "4NE1",
  "vendor": "NEURA Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/4NE1-humanoid-robot-by-Neura-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/4ne1/",
  "website": "https://neura-robotics.com/",
  "country": "Germany",
  "status": "Early production / limited release",
  "compute": "Onboard computing with integrated AI platform (Neuraverse)",
  "markets": "everyday tasks, Industrial automation, services",
  "llm": "Potential via cloud or edge AI integration",
  "height_cm": "~180",
  "weight_kg": "~80",
  "payload_kg": "15",
  "dof_overall": null,
  "runtime_hours": "~6–8"
 },
 {
  "name": "RayNex G3",
  "vendor": "NineRay",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/RayNex-G3-humanoid-robot-by-NineRay-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/raynex-g3/",
  "website": "https://www.nineraygroup.com/",
  "country": "China",
  "status": "In production",
  "compute": "RayBrain (proprietary)",
  "markets": "Industrial, Manufacturing",
  "llm": "RayBrain AI (custom)",
  "height_cm": "173",
  "weight_kg": "60",
  "payload_kg": "100",
  "dof_overall": "32",
  "runtime_hours": "8"
 },
 {
  "name": "Moby",
  "vendor": "Noble Machines",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/03/Moby-humanoid-robot-by-Noble-Machines.webp",
  "product_link": "https://humanoid.guide/product/moby/",
  "website": "https://www.noblemachines.ai/",
  "country": "US",
  "status": "Prototype",
  "compute": null,
  "markets": "Hospitality, Research & education, service & research labs",
  "llm": "Yes",
  "height_cm": "170",
  "weight_kg": "45",
  "payload_kg": "9",
  "dof_overall": "34",
  "runtime_hours": "5"
 },
 {
  "name": "Dora",
  "vendor": "Noetix Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/08/Humanoidguide_noetix_DORA.webp",
  "product_link": "https://humanoid.guide/product/dora/",
  "website": "https://en.noetixrobotics.com",
  "country": "China",
  "status": "Prototype",
  "compute": "Nvidia Jetson",
  "markets": "education, elder-care, Home assistance",
  "llm": "LLM Speech, Visual Interaction",
  "height_cm": "100",
  "weight_kg": "20",
  "payload_kg": "5",
  "dof_overall": "26",
  "runtime_hours": null
 },
 {
  "name": "Hobbs",
  "vendor": "Noetix Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/Hobbs-humanoid-robot-by-Paxini-humanoid-guide-1.webp",
  "product_link": "https://humanoid.guide/product/hobbs/",
  "website": "https://en.noetixrobotics.com/products-279.html",
  "country": "China",
  "status": "In production",
  "compute": "Embedded x86 or ARM system (not specified)",
  "markets": "Research & education, service demonstration",
  "llm": "Possible via external integration",
  "height_cm": "~120–140",
  "weight_kg": "~40–50",
  "payload_kg": "6",
  "dof_overall": "20",
  "runtime_hours": null
 },
 {
  "name": "N2",
  "vendor": "Noetix Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/08/Humanoidguide_noetix_N2.webp",
  "product_link": "https://humanoid.guide/product/n2/",
  "website": "https://en.noetixrobotics.com",
  "country": "China",
  "status": "Prototype",
  "compute": "Nvidia Jetson, Rockchip RK3588s (8-core, 6 TOPS)",
  "markets": "education, elder-care, Home assistance",
  "llm": "LLM Speech & Visual Interaction",
  "height_cm": "118",
  "weight_kg": "30",
  "payload_kg": "5",
  "dof_overall": "18",
  "runtime_hours": "2"
 },
 {
  "name": "NORI L3",
  "vendor": "Nori Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/NORI-L3-humanoid-robot-by-NORI-ROBOTICS-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/nori-l3/",
  "website": "https://www.norirobotics.com/",
  "country": "China",
  "status": "In production",
  "compute": "AI computer",
  "markets": "AI research, education, Home service",
  "llm": "Yes",
  "height_cm": "145",
  "weight_kg": "40",
  "payload_kg": "3",
  "dof_overall": "20",
  "runtime_hours": "6"
 },
 {
  "name": "Isaac GR00T",
  "vendor": "NVIDIA",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/Isaac-GR00T-humanoid-robot-by-Wandercraft-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/isaac-gr00t/",
  "website": "https://www.nvidia.com",
  "country": "US",
  "status": "Limited production / pilot deployments",
  "compute": "NVIDIA Jetson AGX Thor T5000 — Blackwell-class GPU with 2, 070 FP4 TFLOPS, 14-core Arm CPU, 128 GB unified memory, configurable 40–130 W",
  "markets": "Academic research, frontier humanoid robotics R&D",
  "llm": "Yes — Isaac GR00T includes open Vision-Language-Action (VLA) foundation models (GR00T N1 family) for humanoid reasoning, language understanding, and multitask behavior",
  "height_cm": "180",
  "weight_kg": "68",
  "payload_kg": "15",
  "dof_overall": "75",
  "runtime_hours": "3"
 },
 {
  "name": "Modular",
  "vendor": "O-ID",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/Modular-humanoid-robot-by-O-ID-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/modular/",
  "website": "https://o-id.net/",
  "country": "Japan",
  "status": "Early production / limited release",
  "compute": null,
  "markets": "commercial automation, Industrial Manufacturing, logistics",
  "llm": "Not specified; assumption: possible via SDK",
  "height_cm": "172",
  "weight_kg": "70",
  "payload_kg": "16",
  "dof_overall": "30",
  "runtime_hours": "4"
 },
 {
  "name": "OpenArm 02",
  "vendor": "OpenArm",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/OpenArm-02-humanoid-arm-by-OpenArm-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/openarm-02/",
  "website": "https://openarm.dev/",
  "country": "Japan",
  "status": "In production",
  "compute": null,
  "markets": "physical-AI/embodied-AI teams worldwide — data collection, teleoperation, and VLA model training, Robotics research labs, universities",
  "llm": "Compatible with external vision-language-action (VLA) models via Hugging Face's LeRobot and similar frameworks, run on the user's own compute",
  "height_cm": null,
  "weight_kg": "30",
  "payload_kg": "15",
  "dof_overall": "14",
  "runtime_hours": null
 },
 {
  "name": "Qinglong V3.0",
  "vendor": "OpenLoong",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Qinglong-V3.0-by-OpenLoong-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/qinglong-v3-0/",
  "website": "https://www.openloong.net/",
  "country": "China",
  "status": "Early production / limited release",
  "compute": "Industrial CPU + AI accelerator / GPU (assumed)",
  "markets": "Academic research, humanoid R&D",
  "llm": "Possible via external system integration",
  "height_cm": "165",
  "weight_kg": "75",
  "payload_kg": "5",
  "dof_overall": "40",
  "runtime_hours": "3"
 },
 {
  "name": "HELIOS",
  "vendor": "ORBIT Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/05/HELIOS-humanoid-robot-by-Orbit-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/helios/",
  "website": "https://www.orbitrobotics.ch/",
  "country": "Switzerland",
  "status": "Prototype",
  "compute": null,
  "markets": "Space research",
  "llm": "Possible experimental AI integration",
  "height_cm": "160",
  "weight_kg": "~60–80",
  "payload_kg": "15",
  "dof_overall": "28",
  "runtime_hours": "3"
 },
 {
  "name": "RoBee",
  "vendor": "Oversonic Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/RoBee-humanoid-robot-OverSonic-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/robee/",
  "website": "https://www.oversonicrobotics.com",
  "country": "Italy",
  "status": "In production",
  "compute": "NVIDIA",
  "markets": "Industrial",
  "llm": "Yes",
  "height_cm": "190",
  "weight_kg": "180",
  "payload_kg": "16",
  "dof_overall": "40",
  "runtime_hours": "8"
 },
 {
  "name": "Kangaroo",
  "vendor": "PAL Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/06/humanoid_Kangaroo.webp",
  "product_link": "https://humanoid.guide/product/kangaroo/",
  "website": "https://pal-robotics.com/robot/kangaroo/",
  "country": "Spain",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "160",
  "weight_kg": "40",
  "payload_kg": "20",
  "dof_overall": "28",
  "runtime_hours": "6"
 },
 {
  "name": "Tora DoubleOne",
  "vendor": "PaXini (PaXini Tech)",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/Tora-DoubleOne-humanoid-robot-by-Paxini-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/tora-doubleone/",
  "website": "https://paxini.com/robot/doubleOne",
  "country": "China",
  "status": "In production, pre-order",
  "compute": "NVIDIA Jetson AGX Orin + x86 real-time controller",
  "markets": "Industrial, logistics, service robotics",
  "llm": "Possible via AGX Orin (not native)",
  "height_cm": "168",
  "weight_kg": "70",
  "payload_kg": "6.5",
  "dof_overall": "58",
  "runtime_hours": "6"
 },
 {
  "name": "PR-34D",
  "vendor": "Perceptyne",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Perceptyne-PR-34D-by-Perceptyne-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/pr-34d/",
  "website": "https://www.perceptyne.com/",
  "country": "India",
  "status": "Commercial Pilots / Early Production",
  "compute": "Dedicated CPU/GPU for AI & Vision",
  "markets": "Automotive Industries, Electronics Manufacturing Services (EMS)",
  "llm": "Yes",
  "height_cm": null,
  "weight_kg": null,
  "payload_kg": "6",
  "dof_overall": "34",
  "runtime_hours": null
 },
 {
  "name": "PHYBOT C1",
  "vendor": "PHYBOT",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/C1-by-PHYBOT.webp",
  "product_link": "https://humanoid.guide/product/phybot-c1/",
  "website": "https://www.phybot.tech/",
  "country": "China",
  "status": "Prototype",
  "compute": "Likely ARM/embedded compute + edge AI module (assumed)",
  "markets": "Research, education, AI labs",
  "llm": "External API",
  "height_cm": "125",
  "weight_kg": "25",
  "payload_kg": "5",
  "dof_overall": "28",
  "runtime_hours": "3"
 },
 {
  "name": "PHYBOT M1",
  "vendor": "PHYBOT",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/PHYBOT-M1-by-PHYBOT-humanoid-guide.png",
  "product_link": "https://humanoid.guide/product/phybot-m1/",
  "website": "https://www.phybot.tech/",
  "country": "China",
  "status": "Early production / limited release",
  "compute": "Intel Core i7 (system controller), NVIDIA Jetson Orin",
  "markets": "General embodied AI testing environments, Heavy object handling, Industrial logistics, Robotics research + academic labs",
  "llm": "Yes",
  "height_cm": "172",
  "weight_kg": "60",
  "payload_kg": "5",
  "dof_overall": "32",
  "runtime_hours": null
 },
 {
  "name": "ProWhite",
  "vendor": "PL-Universe",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/ProWhite-humanoid-robot-by-PL-Universe-humanoid-guide-1.webp",
  "product_link": "https://humanoid.guide/product/prowhite/",
  "website": "https://en.pl-universe.com/",
  "country": "China",
  "status": "In production",
  "compute": "Embedded industrial processor",
  "markets": "education, exhibitions, reception, Service",
  "llm": "Possible via external integration",
  "height_cm": "~155–165",
  "weight_kg": "~45–55",
  "payload_kg": "4",
  "dof_overall": "~28–32",
  "runtime_hours": "~6–8"
 },
 {
  "name": "Zeus 1",
  "vendor": "PL-Universe",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Zeus1-by-PL-Universe-humanoid-guide-1.webp",
  "product_link": "https://humanoid.guide/product/zeus-1/",
  "website": "https://en.pl-universe.com/",
  "country": "China",
  "status": "Production-ready prototype / early commercial units",
  "compute": "Industrial CPU + dedicated AI accelerator (assumed)",
  "markets": "Industrial automation, Manufacturing",
  "llm": "Possible via external system integration",
  "height_cm": "160–175",
  "weight_kg": "~300",
  "payload_kg": "25",
  "dof_overall": "42",
  "runtime_hours": "8"
 },
 {
  "name": "Adam SP",
  "vendor": "PNDbotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/Humanoidguide_Adam_SP.webp",
  "product_link": "https://humanoid.guide/product/adamsp/",
  "website": "https://pndbotics.com/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Industrial automation, service robotics",
  "llm": null,
  "height_cm": "167",
  "weight_kg": "62",
  "payload_kg": "5",
  "dof_overall": "41",
  "runtime_hours": "2"
 },
 {
  "name": "Reachy 2",
  "vendor": "Pollen Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/01/Humanoidguide_Pollen_Reachy_2_wm.webp",
  "product_link": "https://humanoid.guide/product/reachy-2/",
  "website": "https://www.pollen-robotics.com/",
  "country": "France",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "166",
  "weight_kg": "50",
  "payload_kg": "3",
  "dof_overall": "14",
  "runtime_hours": "8"
 },
 {
  "name": "PrimeBOT Q1",
  "vendor": "PrimeBOT",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/PrimeBOT-Q1-humanoid-robot-by-PrimeBOT-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/primebot-q1/",
  "website": "https://www.primebot.cn/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Consumer home use, Developers, Robotics education",
  "llm": "Yes",
  "height_cm": "88",
  "weight_kg": null,
  "payload_kg": null,
  "dof_overall": "22",
  "runtime_hours": null
 },
 {
  "name": "PrimeBOT T1",
  "vendor": "PrimeBOT",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/T1-humanoid-robot-by-PrimeBOT-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/primebot-t1/",
  "website": "https://www.primebot.cn/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Consumer home use",
  "llm": null,
  "height_cm": "60",
  "weight_kg": "8.5",
  "payload_kg": "8",
  "dof_overall": "16",
  "runtime_hours": "4"
 },
 {
  "name": "Psi V1",
  "vendor": "PsiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/Psi-V1-humanoid-robot-by-PsiBot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/psi-v1/",
  "website": "https://www.psibot.ai/",
  "country": "China",
  "status": "In production",
  "compute": "NVIDIA Orin AGX 64GB (275 TOPS)",
  "markets": "Industrial automation, Light industrial tasks",
  "llm": "Supported (edge AI platform enables deployment of large models)",
  "height_cm": "175",
  "weight_kg": "150",
  "payload_kg": "10",
  "dof_overall": "42",
  "runtime_hours": "5"
 },
 {
  "name": "ψ-SynRobot",
  "vendor": "PsiBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/ψ-SynRobot-humanoid-robot-by-PsiBot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/%cf%88-synrobot/",
  "website": "https://www.psibot.ai/",
  "country": "China",
  "status": "Prototype",
  "compute": "Thor computing platform",
  "markets": "Light industrial tasks, Logistics automation, Research & education",
  "llm": "Supported via external deployment (Thor platform enables AI model execution)",
  "height_cm": "145",
  "weight_kg": "65",
  "payload_kg": "5",
  "dof_overall": "18",
  "runtime_hours": "2"
 },
 {
  "name": "FlashBot Arm",
  "vendor": "Pudu Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/FlashBot-Arm-by-Pudu-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/flashbot-arm/",
  "website": "https://www.pudurobotics.com/",
  "country": "China",
  "status": "In production",
  "compute": null,
  "markets": "Hospitality, household services, logistics, Research & education, retail restocking",
  "llm": null,
  "height_cm": "144",
  "weight_kg": "70",
  "payload_kg": "15",
  "dof_overall": null,
  "runtime_hours": "8"
 },
 {
  "name": "Pudu D9",
  "vendor": "Pudu Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/01/Humanoidguide_PuduD9_wm.webp",
  "product_link": "https://humanoid.guide/product/pudu-d9/",
  "website": "https://www.pudurobotics.com/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "170",
  "weight_kg": "55",
  "payload_kg": "20",
  "dof_overall": "42",
  "runtime_hours": "1.5"
 },
 {
  "name": "RB-Y1",
  "vendor": "Rainbow Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/01/Humanoidguide_RB-Y1.webp",
  "product_link": "https://humanoid.guide/product/rb-y1/",
  "website": "https://www.rainbow-robotics.com/en_main",
  "country": "South Korea",
  "status": "In production",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "160",
  "weight_kg": "131",
  "payload_kg": "3",
  "dof_overall": "24",
  "runtime_hours": "3"
 },
 {
  "name": "Reflex",
  "vendor": "Reflex Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Reflex-humanoid-robot-by-Reflex-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/reflex/",
  "website": "http://reflexrobotics.com",
  "country": "US",
  "status": "Prototype",
  "compute": "0.0",
  "markets": "Warehousing & Logistics",
  "llm": "0.0",
  "height_cm": null,
  "weight_kg": null,
  "payload_kg": null,
  "dof_overall": null,
  "runtime_hours": "16"
 },
 {
  "name": "Robbyant R1",
  "vendor": "Robbyant (Ant Lingbo Technology), part of Ant Group (China)",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/Robbyant-R1-by-Ant-Group.png",
  "product_link": "https://humanoid.guide/product/robbyant-r1/",
  "website": "https://www.antgroup.com/en",
  "country": "China",
  "status": "In production",
  "compute": null,
  "markets": "Hospitality, kitchens, service, hospitality, tourism (museum tours), healthcare / medical assistance, public services, institutional deployments (not consumer).",
  "llm": "Bailing LLM",
  "height_cm": "160",
  "weight_kg": "110",
  "payload_kg": "6",
  "dof_overall": "34",
  "runtime_hours": null
 },
 {
  "name": "ROBO-T1",
  "vendor": "Robo Robotics Inc.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/ROBO-T1-humanoid-robot-by-ROBO-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/robo-t1/",
  "website": "http://www.robo.inc",
  "country": "US",
  "status": "In production",
  "compute": null,
  "markets": "Industrial automation, Manufacturing",
  "llm": "Behavior learning from demonstrations",
  "height_cm": "130",
  "weight_kg": "50",
  "payload_kg": "5",
  "dof_overall": "12",
  "runtime_hours": "4"
 },
 {
  "name": "TITAN",
  "vendor": "RoboForce",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/humanoid_RoboForce_TITAN-1.webp",
  "product_link": "https://humanoid.guide/product/titan/",
  "website": "http://www.roboforce.ai",
  "country": "US",
  "status": "Prototype",
  "compute": null,
  "markets": "Data Center, Manufacturing, Mining, Shipping, Solar, Space",
  "llm": null,
  "height_cm": "210",
  "weight_kg": null,
  "payload_kg": "40",
  "dof_overall": null,
  "runtime_hours": "8"
 },
 {
  "name": "Robin",
  "vendor": "Roboligent Inc.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Robin-by-Roboligent-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/robin/",
  "website": "https://www.roboligent.com/",
  "country": "US",
  "status": "In production",
  "compute": null,
  "markets": "factory automation, logistics, Manufacturing, Warehouse",
  "llm": null,
  "height_cm": "150",
  "weight_kg": "80",
  "payload_kg": "10",
  "dof_overall": "14",
  "runtime_hours": "8"
 },
 {
  "name": "RNoid",
  "vendor": "Robot.com",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/R-noid-by-robot.com_.webp",
  "product_link": "https://humanoid.guide/product/r-noid/",
  "website": "https://www.robot.com/",
  "country": "US",
  "status": "Production-ready prototype / early commercial units",
  "compute": "ARM-based CPU + embedded AI accelerator (assumed)",
  "markets": "Hospitality, reception, Workplace assistance, light logistics, education",
  "llm": "Cloud-based LLM dialogue support",
  "height_cm": "160",
  "weight_kg": "50",
  "payload_kg": "9",
  "dof_overall": "22",
  "runtime_hours": "6"
 },
 {
  "name": "Robotera L7",
  "vendor": "Robotera",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/ROBOTERA-L7-humanoid-robot-by-ROBOTERA-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/robotera-l7/",
  "website": "https://www.robotera.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "“ERA‑42” on‑board embodied‑AI computer",
  "markets": "factory automation, Industrial automation, service & research labs",
  "llm": "ERA‑42 large multimodal model for vision & language",
  "height_cm": "171",
  "weight_kg": "65",
  "payload_kg": "20",
  "dof_overall": "55",
  "runtime_hours": null
 },
 {
  "name": "Robotera M7",
  "vendor": "Robotera",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/ROBOTERA-M7-humanoid-robot-by-ROBOTERA-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/robotera-m7/",
  "website": "https://www.robotera.com/",
  "country": "China",
  "status": "In production",
  "compute": null,
  "markets": "AI development, logistics, Manufacturing, Research",
  "llm": "Yes, compatible with Robotera’s embodied AI/VLA models",
  "height_cm": "119",
  "weight_kg": "43",
  "payload_kg": "20",
  "dof_overall": "43",
  "runtime_hours": null
 },
 {
  "name": "ROBOTERA Q5",
  "vendor": "Robotera",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/ROBOTERA-Q5-humanoid-robot-by-ROBOTERA-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/robotera-q5/",
  "website": "https://www.robotera.com/",
  "country": "China",
  "status": "In production",
  "compute": null,
  "markets": "education, healthcare, Hospitality, retail, tourism",
  "llm": "Yes — preloaded with DeepSeek LLM, supports custom RAG knowledge bases",
  "height_cm": "165",
  "weight_kg": "70",
  "payload_kg": "10",
  "dof_overall": "44",
  "runtime_hours": "4"
 },
 {
  "name": "AI Sapiens K1",
  "vendor": "Robotis",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/AI-Sapiens-K1-humanoid-robot-by-Robotis-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/ai-sapiens-k1/",
  "website": "https://www.robotis.us/",
  "country": "South Korea",
  "status": "In production",
  "compute": "NVIDIA Jetson Orin NX 16GB — 8-core Arm Cortex-A78AE, 1024-core Ampere GPU, 32 Tensor Cores, 157 TOPS, 256 GB SSD",
  "markets": "education, Research, robotics development",
  "llm": "Not native — open ROS 2 stack permits it",
  "height_cm": "135.5",
  "weight_kg": "35",
  "payload_kg": "4",
  "dof_overall": "23",
  "runtime_hours": "2"
 },
 {
  "name": "AI Worker",
  "vendor": "Robotis",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/Humanoidguide_RobotIS_AI_Worker.webp",
  "product_link": "https://humanoid.guide/product/ai-worker/",
  "website": "https://ai.robotis.com/",
  "country": "South Korea",
  "status": "In production",
  "compute": "AGX Orin, Nvidia Jetson",
  "markets": "logistics, Manufacturing, R&D",
  "llm": "ACT, GR00T, PI",
  "height_cm": "162",
  "weight_kg": "90",
  "payload_kg": "6",
  "dof_overall": "25",
  "runtime_hours": "4"
 },
 {
  "name": "K0",
  "vendor": "Robotis",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/K0-humanoid-robot-by-Robotis-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/k0-by-robotis/",
  "website": "https://ai.robotis.com/",
  "country": "South Korea",
  "status": "Prototype",
  "compute": "Cortex-A76 ×4 + Cortex-A55 ×4, Mali-G610",
  "markets": "Research & education",
  "llm": "Possible via external compute (not native)",
  "height_cm": "130",
  "weight_kg": "34",
  "payload_kg": "5",
  "dof_overall": "23",
  "runtime_hours": "1"
 },
 {
  "name": "IGRIS-C",
  "vendor": "ROBROS",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/IGRIS-C-humanoid-robot-ROBROS-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/igris-c/",
  "website": "https://www.robros.co.kr/en",
  "country": "South Korea",
  "status": "Production",
  "compute": "NUC i7",
  "markets": "Industrial Manufacturing",
  "llm": null,
  "height_cm": "154",
  "weight_kg": "56",
  "payload_kg": "6",
  "dof_overall": "43",
  "runtime_hours": "3"
 },
 {
  "name": "Phoenix",
  "vendor": "Sanctuary AI",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_Phoenix_wm.webp",
  "product_link": "https://humanoid.guide/product/phoenix/",
  "website": "https://sanctuary.ai/product/",
  "country": "Canada",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "170",
  "weight_kg": "70",
  "payload_kg": "25",
  "dof_overall": "75",
  "runtime_hours": "8"
 },
 {
  "name": "Roboto Origin",
  "vendor": "Shanghai RoboParty Technology Co., Ltd.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/Roboto-Origin-humanoid-robot-by-Robo-Party-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/roboto-origin/",
  "website": "https://www.roboparty.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "D-Robotics RDK X5: 8× Cortex-A55 @ 1.5 GHz, 10 TOPS BPU, 32 GFLOPS GPU",
  "markets": "education, makers, Research, robotics development",
  "llm": null,
  "height_cm": "125",
  "weight_kg": "34",
  "payload_kg": "5",
  "dof_overall": "23",
  "runtime_hours": "2"
 },
 {
  "name": "DUCO",
  "vendor": "Siasun Robot & Automation",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/DUCO-humanoid-robot-by-Siasun-Robot-Automation-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/duco/",
  "website": "https://www.siasun.com",
  "country": "China",
  "status": "Prototype",
  "compute": "Industrial PC with AI acceleration",
  "markets": "Industrial, logistics, service robotics",
  "llm": "Possible via external integration",
  "height_cm": "~150–160",
  "weight_kg": "~90–110",
  "payload_kg": "10",
  "dof_overall": "~30–35",
  "runtime_hours": "~6–8"
 },
 {
  "name": "Songxing",
  "vendor": "Siasun Robot & Automation",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Songxing-by-Siasun-RobotAutomation-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/songxing/",
  "website": "https://en.siasun.com/",
  "country": "China",
  "status": "Early production / limited release",
  "compute": "Industrial x86 CPU + optional NVIDIA GPU (assumed)",
  "markets": "exhibitions, Industrial, Industrial R&D, Research & education",
  "llm": "Yes",
  "height_cm": "165",
  "weight_kg": "85",
  "payload_kg": "12",
  "dof_overall": "38",
  "runtime_hours": "3"
 },
 {
  "name": "I-Series",
  "vendor": "Simplexity Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/03/Simplexity-Robotics-I-Series-humanoid-robot-by-Xiaomi-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/simplexity-robotics-i-series/",
  "website": "http://N/A",
  "country": "China",
  "status": "Prototype",
  "compute": "AI compute platform (likely GPU + edge AI accelerators)",
  "markets": "AI research, Industrial automation, logistics, retail",
  "llm": "Yes",
  "height_cm": "175",
  "weight_kg": "60",
  "payload_kg": "5",
  "dof_overall": "20",
  "runtime_hours": "2"
 },
 {
  "name": "Moz1",
  "vendor": "Spirit AI",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Moz1-by-Spirit-AI-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/moz1/",
  "website": "https://spirit-ai.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "Industrial CPU + AI accelerator / GPU (assumed)",
  "markets": "AI research, education, service robotics",
  "llm": "Possible via external system integration",
  "height_cm": "160",
  "weight_kg": "70",
  "payload_kg": "26",
  "dof_overall": "26",
  "runtime_hours": "3"
 },
 {
  "name": "Steve",
  "vendor": "Sulu.be",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/humanoid_Steve_Sulube.webp",
  "product_link": "https://humanoid.guide/product/steve/",
  "website": "https://jandecoster.com/",
  "country": "Belgium",
  "status": "In production",
  "compute": "Arduino",
  "markets": "Entertainment, Hospitality",
  "llm": "OpenAI",
  "height_cm": "210",
  "weight_kg": "140",
  "payload_kg": "5",
  "dof_overall": "22",
  "runtime_hours": "2"
 },
 {
  "name": "MEMO",
  "vendor": "Sunday Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/humanoid_MEMO_sunday.webp",
  "product_link": "https://humanoid.guide/product/memo/",
  "website": "https://www.sunday.ai",
  "country": "US",
  "status": "Prototype",
  "compute": "Likely onboard GPU-accelerated compute plus edge services for ACT-1",
  "markets": "Domestic home chores",
  "llm": "Uses ACT-1 robot foundation model for policy and planning; no public integration with general-purpose chat LLMs announced",
  "height_cm": "170",
  "weight_kg": "77",
  "payload_kg": "6",
  "dof_overall": "20",
  "runtime_hours": "4"
 },
 {
  "name": "Bimanual",
  "vendor": "Svaya Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Bimanual-by-Svaya-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/bimanual/",
  "website": "https://svayarobotics.com/",
  "country": "India",
  "status": "Early production / limited release",
  "compute": "Industrial x86 CPU + optional NVIDIA GPU (assumed)",
  "markets": "Industrial R&D, Research & education",
  "llm": "Possible via external system integration",
  "height_cm": "155",
  "weight_kg": "70",
  "payload_kg": "10",
  "dof_overall": "12",
  "runtime_hours": "2"
 },
 {
  "name": "Onero H1",
  "vendor": "SwitchBot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/Onero-H1-humanoid-robot-by-SwitchBot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/onero-h1/",
  "website": "https://www.switch-bot.com",
  "country": "Japan",
  "status": "Prototype",
  "compute": "ARM-based onboard computer (assumed)",
  "markets": "domestic assistance, Smart home",
  "llm": "Possible via cloud services",
  "height_cm": "~120–130",
  "weight_kg": "~35",
  "payload_kg": "5",
  "dof_overall": "~28–32",
  "runtime_hours": "~4–6"
 },
 {
  "name": "Eggie",
  "vendor": "Tangible Robots",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Eggie-by-Tangible-Robots.webp",
  "product_link": "https://humanoid.guide/product/eggie/",
  "website": "https://tangiblerobots.ai/",
  "country": "US",
  "status": "Prototype",
  "compute": "Likely NVIDIA Jetson or similar embedded AI board",
  "markets": "exhibitions, Home assistance, Research & education",
  "llm": "Likely via cloud API (OpenAI, Alibaba Qwen, Baidu, etc.)",
  "height_cm": "160",
  "weight_kg": "45",
  "payload_kg": "4",
  "dof_overall": "20",
  "runtime_hours": "7"
 },
 {
  "name": "TARS",
  "vendor": "TARS Robotics (Shanghai)",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/TARS-humanoid-robot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/tars/",
  "website": "https://www.tarsupv.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "Assumed AI acceleration hardware onboard",
  "markets": "Industrial automation, Industrial logistics, Manufacturing",
  "llm": "Possible via external system integration",
  "height_cm": "160–175",
  "weight_kg": "80",
  "payload_kg": "15",
  "dof_overall": null,
  "runtime_hours": "3"
 },
 {
  "name": "TM Xplore 1",
  "vendor": "Techman Robot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/TM-Xplore-1-by-Techman-Robot-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/tm-xplore-1/",
  "website": "https://www.tm-robot.com/en/",
  "country": "Taiwan",
  "status": "Prototype",
  "compute": "NVIDIA Jetson Orin platform for AI inference and edge computing",
  "markets": "electronics/semiconductor factories, Industrial automation, logistics, Manufacturing, Warehouse",
  "llm": "Yes",
  "height_cm": "160–175",
  "weight_kg": null,
  "payload_kg": "6",
  "dof_overall": "22",
  "runtime_hours": "2"
 },
 {
  "name": "ALPHA",
  "vendor": "TeknTrash",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/Humanoidguide_TeknTrash.webp",
  "product_link": "https://humanoid.guide/product/alpha/",
  "website": "https://www.tekntrash.com/",
  "country": "UK",
  "status": "Prototype",
  "compute": "Nvidia Orin AGX 64",
  "markets": "Recycling",
  "llm": "deepseek",
  "height_cm": "200",
  "weight_kg": "90",
  "payload_kg": "5",
  "dof_overall": "13",
  "runtime_hours": "7"
 },
 {
  "name": "Xiao Liu",
  "vendor": "Tencent Robotics X",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/Xiao-Liu-humanoid-robot-by-Tencent-Robotics-X-humanoid-guide-181x435.webp",
  "product_link": "https://humanoid.guide/product/xiao-liu/",
  "website": null,
  "country": null,
  "status": null,
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": null,
  "weight_kg": null,
  "payload_kg": null,
  "dof_overall": null,
  "runtime_hours": null
 },
 {
  "name": "OPTIMUS GEN 3",
  "vendor": "Tesla",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/OPTIMUS-V3-humanoid-robot-by-Tesla-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/optimus-gen-3/",
  "website": "https://www.tesla.com/en_in/AI",
  "country": "US",
  "status": "In production",
  "compute": "AI4 & AI5 CHIP",
  "markets": "Consumer home use, domestic assistance, Industrial automation, logistics, Manufacturing",
  "llm": "XAI GROK",
  "height_cm": "180",
  "weight_kg": "45",
  "payload_kg": "40",
  "dof_overall": "75",
  "runtime_hours": "5"
 },
 {
  "name": "ToraOne",
  "vendor": "Tokyo Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/01/Humanoidguide_ToraOne.webp",
  "product_link": "https://humanoid.guide/product/toraone/",
  "website": "https://paxini.com/robot",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "186",
  "weight_kg": null,
  "payload_kg": "6",
  "dof_overall": "47",
  "runtime_hours": "8"
 },
 {
  "name": "Torobo",
  "vendor": "Tokyo Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_Torobo_wm.webp",
  "product_link": "https://humanoid.guide/product/torobo/",
  "website": "https://robotics.tokyo/",
  "country": "Japan",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "166",
  "weight_kg": "160",
  "payload_kg": "20",
  "dof_overall": "24",
  "runtime_hours": "3"
 },
 {
  "name": "Xiao Tuo",
  "vendor": "TOPSTAR Group",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/Xiao-Tuo-by-TOPSTAR-copy.webp",
  "product_link": "https://humanoid.guide/product/xiao-tuo/",
  "website": "https://www.topstarmachine.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "Likely ARM/embedded compute + edge AI module (assumed)",
  "markets": "Industrial R&D, Research & education",
  "llm": "Yes",
  "height_cm": "120",
  "weight_kg": "40",
  "payload_kg": "5",
  "dof_overall": "30",
  "runtime_hours": "3"
 },
 {
  "name": "CUE7",
  "vendor": "Toyota Motor Corporation",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/04/CUE7-humanoid-robot-by-Toyota-humanoid-guide.png",
  "product_link": "https://humanoid.guide/product/cue7/",
  "website": "https://global.toyota/en/",
  "country": "Japan",
  "status": "Prototype",
  "compute": null,
  "markets": "Research and robotics development",
  "llm": null,
  "height_cm": "218",
  "weight_kg": "74",
  "payload_kg": "6",
  "dof_overall": null,
  "runtime_hours": null
 },
 {
  "name": "Tobi",
  "vendor": "TwoLabs",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/Tobi-humanoid-robot-by-Two-Labs-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/tobi/",
  "website": "https://www.twolabs.ai/",
  "country": "US",
  "status": "Prototype",
  "compute": null,
  "markets": "Elder care — nursing homes, senior living, assisted living, care facilities",
  "llm": "Yes",
  "height_cm": "150",
  "weight_kg": "60",
  "payload_kg": "5",
  "dof_overall": "16",
  "runtime_hours": "5"
 },
 {
  "name": "Cruzr S2",
  "vendor": "UBTECH Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/Cruzr-S2-by-UbTech-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/cruzr-s2/",
  "website": "https://www.ubtrobot.com/en/",
  "country": "China",
  "status": "In production",
  "compute": "Industrial CPU + optional AI accelerator (assumed)",
  "markets": "healthcare, Industrial, logistics",
  "llm": "Yes",
  "height_cm": "175",
  "weight_kg": "150",
  "payload_kg": "15",
  "dof_overall": ">20",
  "runtime_hours": "6"
 },
 {
  "name": "Cruzr Y1",
  "vendor": "UBTECH Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/Cruzr-Y1-humanoid-robot-by-UBTech-Robotics-humanoid-guide-1.webp",
  "product_link": "https://humanoid.guide/product/cruzr-y1/",
  "website": "https://www.ubtrobot.com/en/",
  "country": "China",
  "status": "In production",
  "compute": "D-Robotics S100P + S600 AI computing chips",
  "markets": "logistics, Manufacturing",
  "llm": "Yes (AI language-vision-action models)",
  "height_cm": "170",
  "weight_kg": "90",
  "payload_kg": "10",
  "dof_overall": "14",
  "runtime_hours": "4"
 },
 {
  "name": "U1 Pro",
  "vendor": "UBTECH Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/U1-PRO-humanoid-robot-by-UBTECH-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/u1-pro/",
  "website": "https://www.ubtrobot.com/en/",
  "country": "China",
  "status": "pre-order",
  "compute": "200 TOPS AI processor",
  "markets": "Home Service, Office / Mall, Reception & Guiding, Autonomous Intelligence",
  "llm": "Yes – \"Resonance-LM\" emotional model",
  "height_cm": "183",
  "weight_kg": "42",
  "payload_kg": "15",
  "dof_overall": "88",
  "runtime_hours": "3"
 },
 {
  "name": "Walker C",
  "vendor": "UBTECH Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/08/humanoid_WalkerC.webp",
  "product_link": "https://humanoid.guide/product/walker-c/",
  "website": "https://www.ubtrobot.com/en/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Industries, Lgistics., Manufacturing",
  "llm": "UBTECH “Embodied Interactive Large Model",
  "height_cm": "163",
  "weight_kg": "43",
  "payload_kg": "6",
  "dof_overall": "20",
  "runtime_hours": "2"
 },
 {
  "name": "Walker C1",
  "vendor": "UBTECH Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/05/Walker-C1-humanoid-robot-by-UBTECH-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/walker-c1/",
  "website": "https://www.ubtrobot.com/en/",
  "country": "China",
  "status": "Prototype",
  "compute": "Custom AI compute platform, likely NVIDIA-based",
  "markets": "Commercial Service, exhibitions, Hospitality",
  "llm": "UBTECH “Embodied Interactive Large Model",
  "height_cm": "165",
  "weight_kg": "50",
  "payload_kg": "5",
  "dof_overall": "26",
  "runtime_hours": "3"
 },
 {
  "name": "Walker S2",
  "vendor": "UBTECH Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/08/humanoid_Walker_S2_Ubtech.webp",
  "product_link": "https://humanoid.guide/product/walker-s2/",
  "website": "https://www.commercial.ubtrobot.com/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Industries, Lgistics.",
  "llm": null,
  "height_cm": "176",
  "weight_kg": "43",
  "payload_kg": "15",
  "dof_overall": "52",
  "runtime_hours": "2"
 },
 {
  "name": "Operator (OP1)",
  "vendor": "Ultra Robotics Corp",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/Operator-OP1-humanoid-robot-by-Ultra-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/operator-op1/",
  "website": "https://www.ultra.tech/",
  "country": "US",
  "status": "In production",
  "compute": "Linux + NVIDIA Jetson-class on-board compute",
  "markets": "US e-commerce fulfillment and warehouse operations — order packaging, sorting, kitting, and returns processing",
  "llm": "Not a chat-style LLM, plus \"Fleet AI\" continuous learning across all deployed robots, uses neural networks trained on teleoperation data that output joint and gripper positions at 10 Hz — VLA-class perception-to-action policy",
  "height_cm": "180",
  "weight_kg": "140",
  "payload_kg": "5",
  "dof_overall": "14",
  "runtime_hours": "2"
 },
 {
  "name": "Northstar",
  "vendor": "UMA",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/Northstar-humanoid-robot-by-UMA-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/northstar/",
  "website": "https://uma.bot/",
  "country": "France",
  "status": "Prototype",
  "compute": null,
  "markets": "Consumer home use, healthcare, logistics, Manufacturing",
  "llm": null,
  "height_cm": "165",
  "weight_kg": "40",
  "payload_kg": "15",
  "dof_overall": "24",
  "runtime_hours": null
 },
 {
  "name": "G1",
  "vendor": "Unitree Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_G1_wm.webp",
  "product_link": "https://humanoid.guide/product/g1/",
  "website": "https://www.unitree.com/g1/",
  "country": "China",
  "status": "In production",
  "compute": "8-core high-performance CPU; EDU with Jetson Orin module as an additional option",
  "markets": null,
  "llm": null,
  "height_cm": "127",
  "weight_kg": "35",
  "payload_kg": "3",
  "dof_overall": "23",
  "runtime_hours": "2"
 },
 {
  "name": "H1-2",
  "vendor": "Unitree Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/H1-2-humanoid-robot-by-Unitree-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/h1-2/",
  "website": "https://www.unitree.com/",
  "country": "China",
  "status": "In production",
  "compute": "Intel i7-1265U / Intel® Iris® Xe Graphics eligible",
  "markets": "Research",
  "llm": "Yes",
  "height_cm": "178",
  "weight_kg": "70",
  "payload_kg": "21",
  "dof_overall": "27",
  "runtime_hours": "2"
 },
 {
  "name": "H2 Plus",
  "vendor": "Unitree Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/06/H2-PLUS-humanoid-robot-by-Unitree-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/h2-plus/",
  "website": "https://www.unitree.com/",
  "country": "China",
  "status": "Limited production / pilot deployments",
  "compute": "Base: Intel Core i5 (platform) + Intel Core i7 (user dev)., Optional accessory: NVIDIA Jetson AGX Thor T5000 — 2, 070 FP4 TFLOPS, 2560-core Blackwell GPU @1.57 GHz, 14-core Arm Neoverse V3AE @2.6 GHz, 128 GB LPDDR5X @273 GB/s, 40–130 W",
  "markets": "Academic research, frontier humanoid robotics R&D, university robotics labs",
  "llm": "Yes — full NVIDIA Isaac GR00T integration: open Vision-Language-Action (VLA) foundation models, Isaac TeleOp, Isaac Sim, Isaac Lab, Isaac ROS",
  "height_cm": "180",
  "weight_kg": "68",
  "payload_kg": "15",
  "dof_overall": "75",
  "runtime_hours": "3"
 },
 {
  "name": "Superman",
  "vendor": "Unitree Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/Superman-humanoid-robot-by-Unitree-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/superman/",
  "website": "https://www.unitree.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "NVIDIA",
  "markets": "Research, technology demonstration",
  "llm": null,
  "height_cm": "170",
  "weight_kg": "45",
  "payload_kg": "6",
  "dof_overall": "20",
  "runtime_hours": "1.5"
 },
 {
  "name": "Unitree R1",
  "vendor": "Unitree Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/07/Humanoidguide_Unitree_R1.webp",
  "product_link": "https://humanoid.guide/product/unitree-r1/",
  "website": "https://www.unitree.com/",
  "country": "China",
  "status": "In production",
  "compute": "On‑board 8‑core CPU + GPU",
  "markets": "hobbyists, individual developer, research labs",
  "llm": "multimodal large language model for speech & image recognition",
  "height_cm": "122",
  "weight_kg": "25",
  "payload_kg": "10",
  "dof_overall": "26",
  "runtime_hours": null
 },
 {
  "name": "Martian",
  "vendor": "Unix Group",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Martian-humanoid-robot-by-Unix-AI-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/martian/",
  "website": "https://www.unix-group.ai",
  "country": "China",
  "status": "Prototype",
  "compute": "100T Computing Power Platform 64GB Ram",
  "markets": "Home Service, Office / Mall, Reception & Guiding, Autonomous Intelligence",
  "llm": "Yes",
  "height_cm": "160",
  "weight_kg": "50",
  "payload_kg": "50",
  "dof_overall": "16",
  "runtime_hours": "9"
 },
 {
  "name": "Panther",
  "vendor": "Unix Group",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Panther-humanoid-robot-by-Unix-AI-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/panther/",
  "website": "https://www.unix-group.ai",
  "country": "China",
  "status": "Advanced prototype / pilot industrial deployment",
  "compute": "Powerful Edge Computing (Up To 2070 TOPS)",
  "markets": "Industrial logistics, Manufacturing, Warehouses",
  "llm": "Yes",
  "height_cm": "160",
  "weight_kg": null,
  "payload_kg": "12",
  "dof_overall": "34",
  "runtime_hours": "8–16"
 },
 {
  "name": "Wanda 2.0",
  "vendor": "Unix Group",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Wanda-2.0-humanoid-robot-by-Unix-AI-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/wanda-2-0/",
  "website": "https://www.unix-group.ai",
  "country": "China",
  "status": "In production",
  "compute": null,
  "markets": "Industrial automation, logistics, Manufacturing",
  "llm": "Yes",
  "height_cm": "142–168",
  "weight_kg": null,
  "payload_kg": "12",
  "dof_overall": "22",
  "runtime_hours": "8–16"
 },
 {
  "name": "Motion 2",
  "vendor": "VinMotion",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/Motion-2-humanoid-robot-by-VinMotion-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/motion-2/",
  "website": "https://vinmotion.net/",
  "country": "Vietnam",
  "status": "Prototype",
  "compute": "Embedded CPU + edge AI accelerator (assumed)",
  "markets": "factory automation, Research & education",
  "llm": "Possible via external system integration",
  "height_cm": "~160–165",
  "weight_kg": "~60–75",
  "payload_kg": "10",
  "dof_overall": "~32–40",
  "runtime_hours": "4"
 },
 {
  "name": "Walden",
  "vendor": "Walden Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/08/Walden-humanoid-robot-by-Walden-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/walden/",
  "website": "https://www.waldenrobotics.com/",
  "country": "US",
  "status": "Early production / limited release",
  "compute": null,
  "markets": "logistics, Manufacturing",
  "llm": "Yes, powered by proprietary \"Large Behavior Models\" (LBMs)",
  "height_cm": "165",
  "weight_kg": "90",
  "payload_kg": "15",
  "dof_overall": "24",
  "runtime_hours": "4"
 },
 {
  "name": "CALVIN-40",
  "vendor": "Wandercraft",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/05/CALVIN-40-humanoid-robot-by-Wandercraft-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/calvin-40/",
  "website": "https://en.wandercraft.eu/",
  "country": "France",
  "status": "Limited production / pilot deployments",
  "compute": "NVIDIA Jetson edge AI compute, paired with the NVIDIA Isaac robotics platform",
  "markets": "heavy logistics within factories, Industrial Manufacturing",
  "llm": "Yes / Visual Language Model (VLM) reasoning for task interpretation and autonomous operation",
  "height_cm": "170",
  "weight_kg": "80",
  "payload_kg": "40",
  "dof_overall": "28",
  "runtime_hours": "4"
 },
 {
  "name": "Isaac 1",
  "vendor": "Weave Robotics, Inc.",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/Isaac-1-humanoid-robot-by-Weave-Robotics-humanoid-guide-1.webp",
  "product_link": "https://humanoid.guide/product/isaac-1/",
  "website": "https://www.weaverobotics.com",
  "country": "US",
  "status": "pre-order",
  "compute": null,
  "markets": "Domestic home chores, Everyday home life, Home assistance",
  "llm": null,
  "height_cm": "160",
  "weight_kg": "40",
  "payload_kg": "10",
  "dof_overall": "21",
  "runtime_hours": "8"
 },
 {
  "name": "THEMIS V2",
  "vendor": "Westwood Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/03/Humanoidguide_THEMIS_V2_wm.webp",
  "product_link": "https://humanoid.guide/product/themis-v2/",
  "website": "https://www.westwoodrobotics.io/",
  "country": "US",
  "status": "In production",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "160",
  "weight_kg": "32",
  "payload_kg": "15",
  "dof_overall": "40",
  "runtime_hours": null
 },
 {
  "name": "ALLEX",
  "vendor": "WIRobotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/08/humanoid_ALLEX_WiRobotics.webp",
  "product_link": "https://humanoid.guide/product/allex/",
  "website": "http://www.wirobotics.com",
  "country": "South Korea",
  "status": "Prototype",
  "compute": null,
  "markets": "Commercial cleaning, Home service, Lgistics.",
  "llm": "Strategic partnership with RLWRLD",
  "height_cm": null,
  "weight_kg": null,
  "payload_kg": "30",
  "dof_overall": null,
  "runtime_hours": null
 },
 {
  "name": "Totan O1",
  "vendor": "WL Robotics (WL Robo)",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Titan-O1-humanoid-robot-by-Wirobo-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/totan-o1/",
  "website": "https://wlrobo.com/",
  "country": "China",
  "status": "Limited production / pilot deployments",
  "compute": "Likely Intel i7 / NVIDIA Jetson or similar AI module",
  "markets": "AI research teams, education, robotics labs, universities",
  "llm": "Possible via ROS + external AI stack; not native onboard LLM",
  "height_cm": "134",
  "weight_kg": "34",
  "payload_kg": "10",
  "dof_overall": "30",
  "runtime_hours": "1.5–2.5"
 },
 {
  "name": "Syntro",
  "vendor": "WorkFar Technologies (USA)",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Syntro-humanoid-robot-by-WorkFar-Robotics-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/syntro/",
  "website": "https://www.workfar.com/",
  "country": "US",
  "status": "In production",
  "compute": "Intel multicore (exact GPUs not published)",
  "markets": "Industrial automation, logistics, Manufacturing",
  "llm": null,
  "height_cm": "170",
  "weight_kg": "108",
  "payload_kg": "20",
  "dof_overall": "45",
  "runtime_hours": null
 },
 {
  "name": "QUANTA X2",
  "vendor": "X Square Robot",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/08/humanoid_QUANTA_X2.webp",
  "product_link": "https://humanoid.guide/product/quanta-x2/",
  "website": "http://x2robot.com",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Commercial cleaning, Home service, Lgistics., Research & education",
  "llm": null,
  "height_cm": "172",
  "weight_kg": "95",
  "payload_kg": "6",
  "dof_overall": "62",
  "runtime_hours": "2"
 },
 {
  "name": "Omni",
  "vendor": "X-Humanoid",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/05/Omni-humanoid-robot-by-X-Humanoid-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/omni/",
  "website": "https://www.x-humanoid.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "High-performance onboard compute (likely NVIDIA-based AI module)",
  "markets": "Interactive service, logistics, Research",
  "llm": "Possible (via external AI stack)",
  "height_cm": "~165",
  "weight_kg": "~55–75",
  "payload_kg": "10",
  "dof_overall": "32",
  "runtime_hours": "2"
 },
 {
  "name": "Tian Yi 2.0",
  "vendor": "X-Humanoid",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/01/Tian-Yi-2.0-humanoid-robot-by-Paxini-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/tian-yi-2-0/",
  "website": "https://www.x-humanoid.com/detail/tianyi.html",
  "country": "China",
  "status": "In production",
  "compute": "Large embodied AI platform (HuiSi KaiWu)",
  "markets": "Industrial, inspection, patrol, service robotics",
  "llm": "Integrated large embodied AI models",
  "height_cm": "~160–180",
  "weight_kg": null,
  "payload_kg": "18",
  "dof_overall": "20",
  "runtime_hours": null
 },
 {
  "name": "Tien Kung 3.0",
  "vendor": "X-Humanoid",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/Tien-Kung-3.0-humanoid-robot-by-X-HUMANOID-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/tien-kung-3-0/",
  "website": "https://www.x-humanoid.com/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": "Industrial R&D, Research, robotics labs",
  "llm": "Supported by embodied AI platform (Hui Si Kai Wu)",
  "height_cm": "169",
  "weight_kg": "62",
  "payload_kg": "15",
  "dof_overall": "43",
  "runtime_hours": "~1.5–2"
 },
 {
  "name": "CyberOne v2",
  "vendor": "Xiaomi",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/03/Cyberone-v2-humanoid-robot-by-Xiaomi-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/cyberone-v2/",
  "website": "http://mi.com",
  "country": "China",
  "status": "Prototype",
  "compute": "Custom AI compute platform (not publicly specified)",
  "markets": "AI development, future service robotics, Research",
  "llm": null,
  "height_cm": "177",
  "weight_kg": "52",
  "payload_kg": "3",
  "dof_overall": "21",
  "runtime_hours": "3"
 },
 {
  "name": "IRON",
  "vendor": "Xpeng",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/11/Humanoidguide_IRON_-1.webp",
  "product_link": "https://humanoid.guide/product/iron/",
  "website": "https://www.pxing.com/en/index",
  "country": "China",
  "status": "Prototype",
  "compute": "XPENG Turing AI chips",
  "markets": "Main market Early focus on commercial deployments",
  "llm": "Vision‑Language‑Task (VLT)",
  "height_cm": "173",
  "weight_kg": "70",
  "payload_kg": "20",
  "dof_overall": "60",
  "runtime_hours": "4"
 },
 {
  "name": "IRON",
  "vendor": "Xpeng",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2024/11/Humanoidguide_IRON_wm.webp",
  "product_link": "https://humanoid.guide/product/iron_prototype/",
  "website": "https://www.pxing.com/en/index",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "180",
  "weight_kg": "90",
  "payload_kg": "20",
  "dof_overall": "26",
  "runtime_hours": "4"
 },
 {
  "name": "DEUX",
  "vendor": "XYZ",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/07/DEUX-humanoid-robot-by-XYZ-Robotics-humanoid-guide-1.webp",
  "product_link": "https://humanoid.guide/product/deux/",
  "website": "https://xyzcorp.imweb.me/",
  "country": "South Korea",
  "status": "In production",
  "compute": "NVIDIA Thor",
  "markets": "Service environments — stores, offices, hospitals, homes",
  "llm": "Brain X — agentic AI with continuously learning behavior models",
  "height_cm": "155",
  "weight_kg": "60",
  "payload_kg": "11",
  "dof_overall": "32",
  "runtime_hours": null
 },
 {
  "name": "Zerith H1",
  "vendor": "Zerith Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/ZERITH-H1-humanoid-robot-by-Zerith-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/zerith-h1/",
  "website": "https://casbot.tech/",
  "country": "China",
  "status": "In production",
  "compute": "Dual Intel Core i7 processors",
  "markets": "Industrial automation, logistics, manufacturing inspection, Service",
  "llm": "Possible via ROS2 stacks but not publicly documented",
  "height_cm": "~180",
  "weight_kg": "55",
  "payload_kg": "10",
  "dof_overall": "23",
  "runtime_hours": "~3.5–4"
 },
 {
  "name": "Zerith Z1",
  "vendor": "Zerith Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/02/ZERITH-Z1-humanoid-robot-by-Zerith-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/zerith-z1/",
  "website": "https://casbot.tech/",
  "country": "China",
  "status": "In production",
  "compute": "Industrial-grade onboard compute",
  "markets": "Industrial automation, logistics, manufacturing inspection, Service",
  "llm": null,
  "height_cm": "145",
  "weight_kg": "33",
  "payload_kg": "8",
  "dof_overall": "27",
  "runtime_hours": "2"
 },
 {
  "name": "Sean",
  "vendor": "Zeroth Robotics",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2026/03/Sean-humanoid-robot-by-ZeroTh-humanoid-guide.webp",
  "product_link": "https://humanoid.guide/product/sean/",
  "website": "https://www.zeroth0.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "Likely onboard edge AI compute (e.g., NVIDIA Jetson class, estimated)",
  "markets": "AI development, Home assistance, Research, retail",
  "llm": null,
  "height_cm": "155",
  "weight_kg": "45",
  "payload_kg": "3",
  "dof_overall": "16",
  "runtime_hours": "2"
 },
 {
  "name": "NAVAI-I3",
  "vendor": "Zhejiang Humanoid Robot Innovation Center",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/12/NAVAI-I3-by-Zhejiang-Humanoid-Robot-Innovation-Center.webp",
  "product_link": "https://humanoid.guide/product/navai-i3/",
  "website": "https://www.zj-humanoid.com/",
  "country": "China",
  "status": "Prototype",
  "compute": "ARM + embedded GPU",
  "markets": "Research institutions, robotics labs, AI development, demonstrations",
  "llm": null,
  "height_cm": "180",
  "weight_kg": "70",
  "payload_kg": "10",
  "dof_overall": "44",
  "runtime_hours": "2"
 },
 {
  "name": "Navigator 2",
  "vendor": "Zhejiang Humanoid Robot Innovation Center",
  "photo_url": "https://humanoid.guide/wp-content/uploads/2025/06/Humanoidguide_Supcon_NAVIAI_wm.webp",
  "product_link": "https://humanoid.guide/product/navigator-2/",
  "website": "https://www.zj-humanoid.com/",
  "country": "China",
  "status": "Prototype",
  "compute": null,
  "markets": null,
  "llm": null,
  "height_cm": "165",
  "weight_kg": "60",
  "payload_kg": "5",
  "dof_overall": "20",
  "runtime_hours": "2"
 }
];

// ── Directory helpers. Show only what a source publishes; never fill gaps with defaults. ──
const RFR_NOT_PUBLISHED = 'Not published';
const RFR_GENERIC_WORDS = new Set(['robot', 'robots', 'robotics', 'humanoid', 'the', 'ai', 'inc', 'co', 'ltd']);
let rfrBenchmarkRobots = [];

function rfrWords(value) {
    return String(value || '').toLowerCase().normalize('NFKD').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function rfrHost(value) {
    const raw = String(value || '').trim();
    if (!raw || /\s/.test(raw) || !/^(https?:\/\/)?[^/\s.]+(\.[^/\s.]+)+/i.test(raw)) return null;
    try {
        const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
        return { host: url.hostname.toLowerCase().replace(/^www\./, ''), path: url.pathname.replace(/\/+$/, '') };
    } catch (_) {
        return null;
    }
}

/** Directory robots for a manufacturer website, a humanoid.guide product page, or a name. */
function rfrFindRobots(query) {
    const site = rfrHost(query);
    if (site) {
        if (site.host === 'humanoid.guide') {
            return MASTER_HUMANOID_CATALOG.filter(r => {
                const link = rfrHost(r.product_link);
                return link && site.path && link.path === site.path;
            });
        }
        return MASTER_HUMANOID_CATALOG.filter(r => {
            const own = rfrHost(r.website);
            return own && (own.host === site.host || own.host.endsWith('.' + site.host) || site.host.endsWith('.' + own.host));
        });
    }
    const wanted = rfrWords(query);
    if (!wanted.length || wanted.every(w => RFR_GENERIC_WORDS.has(w))) return [];
    return MASTER_HUMANOID_CATALOG.filter(r => {
        const have = rfrWords(`${r.vendor} ${r.name}`);
        return wanted.every(w => have.some(h => h === w || (w.length > 2 && h.startsWith(w))));
    });
}

/** The one directory robot with this exact name and maker, or null. A near match is not a match. */
function rfrExactRobot(name, vendor) {
    const key = (n, v) => {
        const maker = new Set(rfrWords(v));
        return rfrWords(n).filter(w => !maker.has(w) && !RFR_GENERIC_WORDS.has(w)).sort().join(' ');
    };
    const maker = rfrWords(vendor).filter(w => !RFR_GENERIC_WORDS.has(w));
    const wanted = key(name, vendor);
    if (!wanted || !maker.length) return null;
    const found = MASTER_HUMANOID_CATALOG.filter(r =>
        rfrWords(r.vendor).some(w => maker.includes(w)) && key(r.name, r.vendor) === wanted);
    return found.length === 1 ? found[0] : null;
}

function rfrRobotTitle(robot) {
    const name = robot.name || 'Unnamed robot';
    // Skip the maker when the robot's own name already starts with it.
    return !robot.vendor || rfrWords(name)[0] === rfrWords(robot.vendor)[0] ? name : `${robot.vendor} ${name}`;
}

function rfrDirectoryStatus(status) {
    const s = String(status || '').toLowerCase();
    if (!s) return { label: 'Status not published', css: 'is-research' };
    if (s.includes('prototype')) return { label: 'Prototype', css: 'is-research' };
    if (/limited|early|pilot/.test(s)) return { label: 'Limited production', css: 'is-pilot' };
    if (s.includes('production')) return { label: 'In production', css: 'is-deployed' };
    if (s.includes('pre-order')) return { label: 'Pre-order', css: 'is-pilot' };
    return { label: status, css: 'is-research' };
}

function rfrAmount(value, unit) {
    return value ? `${rfrEscape(value)}${unit}` : RFR_NOT_PUBLISHED;
}

function rfrRobotCardHtml(robot) {
    const index = MASTER_HUMANOID_CATALOG.indexOf(robot);
    const status = rfrDirectoryStatus(robot.status);
    const photo = robot.photo_url
        ? `<div class="ri-card-photo-box"><img src="${rfrEscape(robot.photo_url)}" alt="${rfrEscape(rfrRobotTitle(robot))}" class="ri-card-photo" loading="lazy" /></div>`
        : '<div class="ri-card-photo-box ri-photo-placeholder"><i class="fas fa-robot"></i></div>';
    const spec = (label, value, unit) => `<div><dt>${label}</dt><dd${value ? '' : ' class="ri-unknown"'}>${rfrAmount(value, unit)}</dd></div>`;
    return `
        <div class="ri-catalog-card" data-robot-index="${index}">
            ${photo}
            <div class="ri-card-content">
                <div class="ri-card-top-row">
                    <span class="ri-mini-tag">${robot.country ? rfrEscape(robot.country) : 'Country not published'}</span>
                    <span class="ri-badge ${status.css}">${rfrEscape(status.label)}</span>
                </div>
                <h3 class="ri-card-title">${rfrEscape(rfrRobotTitle(robot))}</h3>
                <dl class="ri-card-spec-row">
                    ${spec('Height', robot.height_cm, ' cm')}
                    ${spec('Weight', robot.weight_kg, ' kg')}
                    ${spec('Payload', robot.payload_kg, ' kg')}
                    ${spec('Battery', robot.runtime_hours, ' h')}
                </dl>
                <button type="button" class="btn btn-secondary ri-card-btn" aria-label="View specs for ${rfrEscape(rfrRobotTitle(robot))}">View specs</button>
            </div>
        </div>`;
}

function rfrRenderLookupResults(container, query) {
    const found = rfrFindRobots(query);
    const shown = found.slice(0, 12);
    if (!found.length) {
        container.innerHTML = `
            <div class="ri-lookup-answer">
                <h3>No match in our directory</h3>
                <p>We don’t have a humanoid robot listed for <strong>${rfrEscape(query)}</strong>. That doesn’t mean the company has none. Try the robot’s name, or <a href="#directory">browse all ${MASTER_HUMANOID_CATALOG.length} robots</a>.</p>
            </div>`;
        return;
    }
    container.innerHTML = `
        <div class="ri-lookup-answer">
            <h3>${found.length} ${found.length === 1 ? 'robot' : 'robots'} found for ${rfrEscape(query)}</h3>
            ${found.length > shown.length ? `<p>Showing the first ${shown.length}. Use the directory search below to see the rest.</p>` : ''}
            <div class="ri-catalog-grid">${shown.map(rfrRobotCardHtml).join('')}</div>
        </div>`;
}

function initRobotUrlLookup() {
    const form = document.getElementById('robotLookupForm');
    const input = document.getElementById('robotUrlInput');
    const results = document.getElementById('lookupResults');
    if (!form || !input || !results) return;
    const lookup = query => {
        if (query.trim()) rfrRenderLookupResults(results, query.trim());
    };
    form.addEventListener('submit', event => {
        event.preventDefault();
        lookup(input.value);
    });
    document.querySelectorAll('.ri-chip-btn').forEach(chip => {
        chip.addEventListener('click', () => {
            input.value = chip.getAttribute('data-url') || '';
            lookup(input.value);
        });
    });
}

function rfrEscape(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function rfrStatusClass(status) {
    const s = (status || '').toLowerCase();
    if (s.includes('deploy') || s.includes('available') || s.includes('production')) return 'is-deployed';
    if (s.includes('pilot') || s.includes('trial')) return 'is-pilot';
    return 'is-research';
}

function rfrStatusLabel(status) {
    const s = (status || '').toLowerCase();
    if (s.includes('deploy')) return 'Deployed';
    if (s.includes('production')) return 'In production';
    if (s.includes('available')) return 'Available';
    if (s.includes('pilot') || s.includes('trial')) return 'Pilot';
    if (s.includes('research')) return 'Research';
    return status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Unknown';
}

function rfrSafeUrl(rawUrl) {
    if (!rawUrl) return '';
    const url = String(rawUrl).trim();
    if (/^https?:\/\//i.test(url)) return url;
    return '';
}

function rfrReadCache(key) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.ts) return null;
        if ((Date.now() - Number(parsed.ts)) > RFR_CACHE_TTL_MS) return null;
        return parsed.data || null;
    } catch (err) {
        return null;
    }
}

function rfrWriteCache(key, data) {
    try {
        localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
    } catch (err) {
        // Storage failures should not block page rendering.
    }
}

async function rfrFetchJson(path, { timeoutMs = RFR_FETCH_TIMEOUT_MS, retries = RFR_FETCH_RETRIES } = {}) {
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

        try {
            const res = await fetch(`${RFR_API_BASE}${path}`, {
                headers: { 'Accept': 'application/json' },
                signal: controller.signal
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        } catch (err) {
            lastError = err;
            if (attempt === retries) break;
        } finally {
            clearTimeout(timeoutId);
        }
    }

    throw lastError || new Error('ReadyForRobots request failed');
}

function rfrNormalizeRobots(data) {
    const robots = (data && data.robots) || [];
    return robots
        .filter(r => r && (r.score_total != null) && r.name)
        .sort((a, b) => (Number(b.score_total) || 0) - (Number(a.score_total) || 0))
        .slice(0, 10);
}

function rfrRenderBenchmark(board, robots, { fromCache = false } = {}) {
    if (!board) return;

    if (!robots || robots.length === 0) {
        board.innerHTML = '<div class="ri-empty">Benchmark data is being refreshed - check back soon.</div>';
        return;
    }

    rfrBenchmarkRobots = robots;
    const rows = robots.map((r, i) => {
        const score = Math.round(Number(r.score_total) || 0);
        const heir = (r.heif_total != null) ? Number(r.heif_total).toFixed(2) : '—';
        const statusClass = rfrStatusClass(r.status);
        const statusLabel = rfrStatusLabel(r.status);
        
        // Use a directory photo only when it is exactly the same robot.
        const catalogMatch = rfrExactRobot(r.name, r.vendor);
        const photoUrl = r.photo_url || (catalogMatch ? catalogMatch.photo_url : '');
        const thumbHtml = photoUrl ? `<img src="${rfrEscape(photoUrl)}" alt="${rfrEscape(r.name)}" class="ri-bench-thumb" loading="lazy" />` : '<div class="ri-bench-thumb-placeholder"><i class="fas fa-robot"></i></div>';

        return `
            <div class="ri-row ri-row-clickable" data-benchmark-index="${i}" role="button" tabindex="0" aria-label="View details for ${rfrEscape(r.name)}">
                <div class="ri-rank">${i + 1}</div>
                <div class="ri-robot">
                    ${thumbHtml}
                    <div class="ri-robot-info">
                        <span class="ri-robot-name">${rfrEscape(r.name)}</span>
                        <span class="ri-robot-vendor">${rfrEscape(r.vendor || '')}</span>
                    </div>
                </div>
                <div class="ri-status"><span class="ri-badge ${statusClass}">${statusLabel}</span></div>
                <div class="ri-score">
                    <div class="ri-score-num">${score}</div>
                    <div class="ri-score-bar"><span style="width:${Math.min(100, score)}%"></span></div>
                    <div class="ri-heir">HEIR ${heir}/5</div>
                </div>
            </div>`;
    }).join('');

    board.innerHTML = `
        <div class="ri-row ri-head">
            <div class="ri-rank">#</div>
            <div class="ri-robot">Robot</div>
            <div class="ri-status">Status</div>
            <div class="ri-score">HEIR Score</div>
        </div>
        ${rows}`;

    if (fromCache) {
        board.insertAdjacentHTML('afterbegin', '<div class="ri-empty" style="padding:0.85rem 1rem;font-size:0.9rem;border-bottom:1px solid rgba(255,255,255,0.06);">Showing the last available benchmark snapshot while live data reconnects.</div>');
    }
}

function rfrNormalizeStories(data) {
    const stories = (data && data.topStories) || [];
    return stories.filter(s => s && s.company).slice(0, 6);
}

function rfrRenderBrief(grid, stories, generatedAt, { fromCache = false } = {}) {
    if (!grid) return;

    if (!stories || stories.length === 0) {
        grid.innerHTML = '<div class="ri-empty">Today\'s brief is being assembled - check back soon.</div>';
        return;
    }

    grid.innerHTML = stories.map(s => {
        const company = rfrEscape(s.company);
        const category = rfrEscape(s.category || 'Signal');
        const impact = rfrEscape(s.impact || '');
        const text = rfrEscape(s.snippet || s.summary || '');
        return `
            <article class="ri-brief-card">
                <div class="ri-brief-top">
                    <span class="ri-brief-tag">${category}</span>
                    ${impact ? `<span class="ri-brief-impact">${impact}</span>` : ''}
                </div>
                <h3>${company}</h3>
                <p>${text}</p>
            </article>`;
    }).join('');

    const sec = document.querySelector('.ri-brief-section .section-subtitle');
    if (sec) {
        const oldStamp = sec.querySelector('.ri-stamp');
        if (oldStamp) oldStamp.remove();

        if (generatedAt) {
            const stamp = new Date(generatedAt).toLocaleDateString('en-US', {
                month: 'long',
                day: 'numeric',
                year: 'numeric'
            });
            const suffix = fromCache ? ' (cached)' : '';
            sec.insertAdjacentHTML('beforeend', ` <span class="ri-stamp">Updated ${stamp}${suffix}</span>`);
        }
    }
}

async function loadHumanoidBenchmark() {
    const board = document.getElementById('benchmarkBoard');
    if (!board) return; // Not on robots.html

    try {
        const data = await rfrFetchJson('/humanoid/robots');
        const robots = rfrNormalizeRobots(data);
        rfrRenderBenchmark(board, robots);
        rfrWriteCache(RFR_CACHE_KEYS.benchmark, { robots });
        debugLog(`✓ Loaded ${robots.length} humanoid benchmarks from ReadyForRobots`);
    } catch (err) {
        console.error('Error loading humanoid benchmark:', err);
        const cached = rfrReadCache(RFR_CACHE_KEYS.benchmark);
        if (cached && Array.isArray(cached.robots) && cached.robots.length > 0) {
            rfrRenderBenchmark(board, cached.robots, { fromCache: true });
            return;
        }
        board.innerHTML = '<div class="ri-empty">Couldn\'t reach the live benchmark right now. <a href="https://readyforrobots.com/robots" target="_blank" rel="noopener">View it on ReadyForRobots →</a></div>';
    }
}

async function loadRobotBrief() {
    const grid = document.getElementById('briefGrid');
    if (!grid) return; // Not on robots.html

    try {
        const data = await rfrFetchJson('/newsletter/edition');
        const top = rfrNormalizeStories(data);
        const genAt = data && data.summary && data.summary.generated_at;

        rfrRenderBrief(grid, top, genAt);
        rfrWriteCache(RFR_CACHE_KEYS.brief, { stories: top, generatedAt: genAt || null });
        debugLog(`✓ Loaded ${top.length} brief stories from ReadyForRobots`);
    } catch (err) {
        console.error('Error loading robot brief:', err);
        const cached = rfrReadCache(RFR_CACHE_KEYS.brief);
        if (cached && Array.isArray(cached.stories) && cached.stories.length > 0) {
            rfrRenderBrief(grid, cached.stories, cached.generatedAt, { fromCache: true });
            return;
        }
        grid.innerHTML = '<div class="ri-empty">Couldn\'t reach today\'s brief right now. <a href="https://readyforrobots.com" target="_blank" rel="noopener">Read it on ReadyForRobots →</a></div>';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initRobotUrlLookup();
    initRobotCatalogDirectory();
    loadHumanoidBenchmark();
    loadRobotBrief();
});

debugLog('🤖 LV Robotics website loaded successfully!');
debugLog('💡 Tip: Try the Konami code for a surprise!');


/* ── GLOBAL HUMANOID DIRECTORY & ROBOT PROFILE MODAL ── */

let currentDirectoryFilter = 'all';
let currentDirectorySearch = '';
let currentDirectoryPage = 1;
const ITEMS_PER_PAGE = 12;

/** Show a directory robot, a benchmark robot, or both when they are exactly the same robot. */
function openRobotProfile(robot, benchmark = null) {
    const backdrop = document.getElementById('robotProfileModal');
    const body = document.getElementById('robotModalBody');
    if (!backdrop || !body || (!robot && !benchmark)) return;

    const title = robot ? rfrRobotTitle(robot) : benchmark.name;
    const vendor = robot ? robot.vendor : benchmark.vendor;
    const status = robot ? rfrDirectoryStatus(robot.status) : { label: rfrStatusLabel(benchmark.status), css: rfrStatusClass(benchmark.status) };
    const link = robot ? rfrSafeUrl(robot.website) : '';
    const source = robot ? rfrSafeUrl(robot.product_link) : '';
    const item = (label, value) => `
        <div class="ri-spec-item">
            <span class="ri-spec-label">${label}</span>
            <span class="ri-spec-val${value ? '' : ' ri-unknown'}">${value || RFR_NOT_PUBLISHED}</span>
        </div>`;
    const figure = (label, value, unit) => item(label, value ? rfrEscape(value) + unit : '');
    const score = benchmark ? Math.round(Number(benchmark.score_total) || 0) : null;
    const heir = benchmark && benchmark.heif_total != null ? Number(benchmark.heif_total).toFixed(2) : null;

    body.innerHTML = `
        <div class="ri-result-header">
            <div>
                <h2 class="ri-result-title">${rfrEscape(title)}</h2>
                <p class="ri-result-vendor">${[vendor, robot && robot.country].filter(Boolean).map(rfrEscape).join(' &bull; ')}${link ? ` &bull; <a href="${rfrEscape(link)}" target="_blank" rel="noopener">Manufacturer website</a>` : ''}</p>
                <span class="ri-badge ${status.css}">${rfrEscape(status.label)}</span>
            </div>
            ${benchmark ? `<div class="ri-result-score-box"><div class="ri-score-large">${score}</div><div class="ri-score-sub">HEIR ${heir || '—'}/5 &bull; ReadyForRobots</div></div>` : ''}
        </div>
        ${robot && robot.photo_url ? `<div class="ri-robot-photo-card ri-modal-photo-box"><img src="${rfrEscape(robot.photo_url)}" alt="${rfrEscape(title)}" class="ri-robot-photo" loading="lazy" /></div>` : ''}
        ${robot ? `
        <div class="ri-spec-grid">
            ${figure('Height', robot.height_cm, ' cm')}
            ${figure('Weight', robot.weight_kg, ' kg')}
            ${figure('Payload', robot.payload_kg, ' kg')}
            ${figure('Degrees of freedom', robot.dof_overall, '')}
            ${figure('Battery runtime', robot.runtime_hours, ' hours')}
        </div>
        <div class="ri-spec-grid ri-spec-text">
            ${figure('Computer', robot.compute, '')}
            ${figure('AI and language model', robot.llm, '')}
            ${figure('Intended markets', robot.markets, '')}
        </div>
        <p class="ri-profile-source">Specifications and photo: ${source ? `<a href="${rfrEscape(source)}" target="_blank" rel="noopener">Humanoid.guide</a>` : 'Humanoid.guide'}. We have not tested or verified them. Check with the manufacturer before relying on any figure.</p>`
        : '<p class="ri-profile-source">This robot is in the ReadyForRobots benchmark but not in our directory, so we have no specifications to show.</p>'}
    `;

    backdrop.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    const close = document.getElementById('closeRobotModalBtn');
    if (close) close.focus();
}

function closeRobotProfileModal() {
    const backdrop = document.getElementById('robotProfileModal');
    if (backdrop) {
        backdrop.style.display = 'none';
        document.body.style.overflow = '';
    }
}

function getFilteredRobotCatalog() {
    if (typeof MASTER_HUMANOID_CATALOG === 'undefined' || !Array.isArray(MASTER_HUMANOID_CATALOG)) {
        return [];
    }

    return MASTER_HUMANOID_CATALOG.filter(item => {
        // Search text matching
        if (currentDirectorySearch) {
            const q = currentDirectorySearch.toLowerCase();
            const m = (item.name || '').toLowerCase();
            const v = (item.vendor || '').toLowerCase();
            const c = (item.country || '').toLowerCase();
            const comp = (item.compute || '').toLowerCase();
            if (!m.includes(q) && !v.includes(q) && !c.includes(q) && !comp.includes(q)) {
                return false;
            }
        }

        const status = rfrDirectoryStatus(item.status).label;
        if (currentDirectoryFilter === 'us') return item.country === 'US';
        if (currentDirectoryFilter === 'china') return item.country === 'China';
        if (currentDirectoryFilter === 'korea') return item.country === 'South Korea';
        if (currentDirectoryFilter === 'production') return status === 'In production' || status === 'Limited production';
        if (currentDirectoryFilter === 'prototype') return status === 'Prototype';
        return true;
    });
}

function renderDirectoryGrid() {
    const grid = document.getElementById('catalogGrid');
    const pagination = document.getElementById('catalogPagination');
    if (!grid) return;

    const filtered = getFilteredRobotCatalog();
    if (filtered.length === 0) {
        grid.innerHTML = '<div class="ri-empty"><i class="fas fa-robot"></i> No humanoid robots found matching your search filters.</div>';
        if (pagination) pagination.innerHTML = '';
        return;
    }

    const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
    if (currentDirectoryPage > totalPages) currentDirectoryPage = 1;

    const startIndex = (currentDirectoryPage - 1) * ITEMS_PER_PAGE;
    const pageItems = filtered.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    grid.innerHTML = pageItems.map(rfrRobotCardHtml).join('');

    if (pagination && totalPages > 1) {
        pagination.innerHTML = `
            <button type="button" class="btn btn-secondary" ${currentDirectoryPage === 1 ? 'disabled' : ''} onclick="changeDirectoryPage(${currentDirectoryPage - 1})">
                <i class="fas fa-chevron-left"></i> Previous
            </button>
            <span class="ri-page-indicator">Page ${currentDirectoryPage} of ${totalPages} (${filtered.length} Robots)</span>
            <button type="button" class="btn btn-secondary" ${currentDirectoryPage === totalPages ? 'disabled' : ''} onclick="changeDirectoryPage(${currentDirectoryPage + 1})">
                Next <i class="fas fa-chevron-right"></i>
            </button>
        `;
    } else if (pagination) {
        pagination.innerHTML = `<span class="ri-page-indicator">Showing all ${filtered.length} Robots</span>`;
    }
}

function changeDirectoryPage(page) {
    currentDirectoryPage = page;
    renderDirectoryGrid();
    const sec = document.getElementById('directory');
    if (sec) sec.scrollIntoView({ behavior: 'smooth' });
}

function initRobotCatalogDirectory() {
    const grid = document.getElementById('catalogGrid');
    const search = document.getElementById('catalogSearchInput');
    const pills = document.querySelectorAll('#catalogFilterPills .ri-pill');
    const modalCloseBtn = document.getElementById('closeRobotModalBtn');
    const modalBackdrop = document.getElementById('robotProfileModal');

    if (!grid) return;

    renderDirectoryGrid();

    if (search) {
        search.addEventListener('input', (e) => {
            currentDirectorySearch = e.target.value;
            currentDirectoryPage = 1;
            renderDirectoryGrid();
        });
    }

    pills.forEach(pill => {
        pill.addEventListener('click', () => {
            pills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            currentDirectoryFilter = pill.getAttribute('data-filter') || 'all';
            currentDirectoryPage = 1;
            renderDirectoryGrid();
        });
    });

    if (modalCloseBtn) {
        modalCloseBtn.addEventListener('click', closeRobotProfileModal);
    }
    if (modalBackdrop) {
        modalBackdrop.addEventListener('click', (e) => {
            if (e.target === modalBackdrop) closeRobotProfileModal();
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeRobotProfileModal();
    });

    const openFrom = target => {
        const card = target.closest('[data-robot-index]');
        const row = target.closest('[data-benchmark-index]');
        if (card) openRobotProfile(MASTER_HUMANOID_CATALOG[Number(card.dataset.robotIndex)]);
        else if (row) {
            const entry = rfrBenchmarkRobots[Number(row.dataset.benchmarkIndex)];
            if (entry) openRobotProfile(rfrExactRobot(entry.name, entry.vendor), entry);
        } else return false;
        return true;
    };
    document.addEventListener('click', e => { openFrom(e.target); });
    document.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-benchmark-index]') && openFrom(e.target)) e.preventDefault();
    });
}
