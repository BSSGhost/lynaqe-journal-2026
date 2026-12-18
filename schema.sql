CREATE TABLE IF NOT EXISTS admins (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(120) NOT NULL,
 email VARCHAR(190) NOT NULL UNIQUE,
 password_hash VARCHAR(255) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS admin_sessions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 token_hash CHAR(64) NOT NULL UNIQUE,
 admin_id BIGINT UNSIGNED NOT NULL,
 expires_at DATETIME NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_session_admin FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Authentification par mot de passe administrateur unique (les tables admins / admin_sessions ci-dessus ne sont plus utilisées et peuvent être conservées).
CREATE TABLE IF NOT EXISTS admin_credentials (
 id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
 password_hash VARCHAR(255) NOT NULL,
 env_ref_hash VARCHAR(255) NULL,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS admin_panel_sessions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 token_hash CHAR(64) NOT NULL UNIQUE,
 expires_at DATETIME NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_panel_sessions_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS categories (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(100) NOT NULL UNIQUE,
 description VARCHAR(500) DEFAULT '',
 sort_order INT NOT NULL DEFAULT 0,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS articles (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 title VARCHAR(220) NOT NULL,
 excerpt TEXT,
 content LONGTEXT,
 category_id BIGINT UNSIGNED NULL,
 image_url VARCHAR(500) DEFAULT '',
 is_featured TINYINT(1) NOT NULL DEFAULT 0,
 status ENUM('draft','published') NOT NULL DEFAULT 'draft',
 read_minutes INT NOT NULL DEFAULT 3,
 published_at DATETIME NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_article_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
 INDEX idx_articles_public (status, is_featured, published_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS editions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 title VARCHAR(220) NOT NULL,
 edition_date VARCHAR(100) NOT NULL,
 description TEXT,
 pdf_url VARCHAR(500) NOT NULL,
 cover_url VARCHAR(500) DEFAULT '',
 status ENUM('draft','published') NOT NULL DEFAULT 'draft',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS site_settings (
 setting_key VARCHAR(100) PRIMARY KEY,
 setting_value TEXT NOT NULL,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO categories(name,description,sort_order) VALUES
('Actualités','La vie et les événements du LYNAQE',1),
('Réussite & excellence','Parcours, résultats et initiatives',2),
('Sciences & technologie','Innovation, numérique et découvertes',3),
('Culture & créativité','Arts, culture et expression',4),
('Sport & bien-être','Sport, santé et esprit d’équipe',5),
('La voix des élèves','Témoignages et propositions des élèves',6);
INSERT IGNORE INTO site_settings(setting_key,setting_value) VALUES
('hero_title','L’actualité. Le journal. Notre lycée.'),
('hero_description','Retrouvez les actualités de l’établissement et consultez les éditions officielles du journal du LYNAQE.'),
('hero_kicker','L’INFORMATION PREND VIE AU LYNAQE'),
('featured_heading','À la une.'),
('latest_heading','Les dernières histoires.'),
('rubrics_heading','Explorez nos rubriques.'),
('voice_title','Une idée peut tout changer.'),
('voice_description','Un témoignage, une question, une proposition : le journal est aussi votre espace.'),
('announcement','LE MÉDIA DES ÉLÈVES, DES IDÉES ET DES INITIATIVES');

CREATE TABLE IF NOT EXISTS contributions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(140) NOT NULL,
 student_class VARCHAR(80) DEFAULT '',
 email VARCHAR(190) NOT NULL,
 contribution_type VARCHAR(80) NOT NULL,
 title VARCHAR(220) DEFAULT '',
 message TEXT NOT NULL,
 image_url VARCHAR(500) DEFAULT '',
 status ENUM('pending','accepted','rejected') NOT NULL DEFAULT 'pending',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_contributions_status_created(status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
