package com.ritesh.space_debris_collision.repository;

import com.ritesh.space_debris_collision.entity.Satellite;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface SatelliteRepository extends JpaRepository<Satellite, String> {
    List<Satellite> findByGroupName(String group);

    long countByGroupName(String group);

    @Query("SELECT s.groupName, COUNT(s) FROM Satellite s GROUP BY s.groupName")
    List<Object[]> countGroupedByGroupName();

    @Query("SELECT COUNT(DISTINCT s.noradId) FROM Satellite s")
    long countDistinctNoradIds();

    Satellite findTopByNoradId(Long id);

    List<Satellite> findByNoradIdIn(List<Long> noradIds);

    @Query("""
            SELECT s FROM Satellite s
            WHERE LOWER(s.name) LIKE LOWER(CONCAT('%', :query, '%'))
               OR CAST(s.noradId AS string) LIKE CONCAT('%', :query, '%')
            ORDER BY
                CASE WHEN CAST(s.noradId AS string) = :query THEN 0
                     WHEN CAST(s.noradId AS string) LIKE CONCAT(:query, '%') THEN 1
                     WHEN LOWER(s.name) LIKE LOWER(CONCAT(:query, '%')) THEN 2
                     ELSE 3
                END,
                s.name ASC
            """)
    List<Satellite> searchByNameOrNoradId(@Param("query") String query);
}
