-- The frontend's old default major matched no dept in the course data.
UPDATE users SET major_dept = '資工系（學）' WHERE major_dept = '資訊工程學系';
