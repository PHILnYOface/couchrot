

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:convert';
import 'package:http/http.dart' as http;

class ItemDetailScreen extends StatelessWidget {
  final Map<String, dynamic> item; // Item data to display
  final String category; // Category of the item

  const ItemDetailScreen({super.key, required this.item, required this.category});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Item Detail'),
        actions: [
          IconButton(
            icon:  const Icon(Icons.bookmark_add),
            onPressed: () {
              _showBookmarkMessage(context);
            },
          ),
        ],
      ),
      body: SingleChildScrollView(
        child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              item['title'] ?? item['name'],
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 16),
            if (category.toLowerCase() == 'books')
              _buildBookDetails(),
            if (category.toLowerCase() == 'movies')
              _buildMovieDetails(),
            if (category.toLowerCase() == 'shows')
              _buildShowsDetails(),
            if (category.toLowerCase() == 'games')
              _buildGamesDetails(),
            // Add more details based on the category
          ],
        ),
      ),
      ),
    );
  }

  void _showBookmarkMessage(BuildContext context) async {
    SharedPreferences prefs = await SharedPreferences.getInstance();
    String? username = prefs.getString('username');

    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Item Bookmarked!'),
        duration: Duration(seconds: 2),
      ),
    );

    if (username != null) {  
      print(username);
      final url = 'http://10.0.0.104:8000/add_to_library/$username'; // Replace with your backend URL and username
      final itemData = _buildItemData(category, item); // Adjust according to your item data structure
      print(category);
      print(item);
      http.post(
        Uri.parse(url),
        headers: <String, String>{
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: jsonEncode(itemData),
      ).then((response) {
        if (response.statusCode == 200) {
          print('Item added to lirbrary successfully');
        } else {
          print('Failed to add item to library: ${response.reasonPhrase}');
        }
      }).catchError((error) {
        print('Failed to add item to library: $error');
      });
    } else{
      print('Username not found in SharedPreferences');
    }
  }

  Map<String, dynamic> _buildItemData(String category, Map<String, dynamic> item) {
  switch (category.toLowerCase()) {
    case 'books':
      return {
        "category": category,
        "title": item['title'],
        "subtitle": item['subtitle'],
        "authors": (item['authors'] ?? []).join(", "),
        "publisher": item['publisher'],
        "publishDate": item['publishDate'],
        "description": item['description'],
        "genre": (item['genre'] ?? []).join(", "),
        "imageUrl": item['thumbnail'],
        // Add other book-specific fields here
      };
    case 'movies':
      return {
        "category": category,
        "title": item['title'],
        "release_date": item['release_date'],
        "genre": (item['genre'] ?? []).join(", "),
        "description": item['description'],
        "imageUrl": item['poster_path']
        // Add other movie-specific fields here
      };
    case 'shows':
      return {
        "category": category,
        "title": item['name'],
        "first_air_date": item['first_air_date'],
        "genres": item['genres']?.map((genre) => genre['name'])?.join(", "),
        "number_of_seasons": item['number_of_seasons'],
        "number_of_episodes": item['number_of_episodes'],
        "overview": item['overview'],
        "imageUrl": 'http://image.tmdb.org/t/p/w200${item['poster_path']}',
        // Add other show-specific fields here
      };
    case 'games':
      return {
        "category": category,
        "title": item['name'],
        "released": item['released'],
        "platforms": (item['platforms'] ?? []).join(", "),
        "genres": item['genre']?.map((genre) => genre['name'])?.join(", "),
        'imageUrl': item['background_image']
        // Add other game-specific fields here
      };
    default:
      return {}; // Return an empty map if category is unknown
  }
}

  Widget _buildBookDetails() {
    print(category);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (item['subtitle'] != "N/A")
          Text(
            'Subtitle: ${item['subtitle']}',
            style: const TextStyle(fontSize: 16),
          ),
        Image.network(
          item['thumbnail'] ?? '',
          // height: 400,
          // width: double.infinity,
          fit: BoxFit.cover,
        ),
        const SizedBox(height: 16),
        Text(
          'Author: ${(item['authors'] ?? ["Unknown"]).join(", ")}',
          
          style: const TextStyle(fontSize: 16),
        ),
        if (item['publisher'] != "N/A")
          Text(
            'Publisher: ${item['publisher']}',
          ),
        Text(
          'Genre: ${(item['genre'] ?? ['Unknown']).join(", ")}\n'
          'Publish Date: ${item['publishDate']}\n'
          'Description: ${item['description']}'
        )
      ],
    );
  }

  Widget _buildMovieDetails() {
    print(item);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Image.network(
          item['poster_path'] ?? '',
          width: double.infinity,
          fit: BoxFit.cover,
        ),
        const SizedBox(height: 16),
        Text(
          'Release Date: ${item['release_date'] ?? "Unknown"}\n'
          'Genre: ${(item['genre'] ?? ['Unknown']).join(", ")}\n'
          'Description: ${item['description']}',
          style: const TextStyle(fontSize: 16),
        ),
      ],
    );
  }

  Widget _buildShowsDetails() {
    print(item);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Image.network(
          'http://image.tmdb.org/t/p/w200${item['poster_path']}',
          width: double.infinity,
          fit: BoxFit.cover,
        ),
        const SizedBox(height: 16),
        Text(
          'First Episode Air Date: ${item['first_air_date'] ?? "Unknown"}\n'
          'Networks: ${item['networks']?.map((network) => network['name'])?.join(", ") ?? "Unknown"}\n'
          'Genres: ${item['genres']?.map((genre) => genre['name'])?.join(", ") ?? "Unknown"}\n'
          'Seasons: ${item['number_of_seasons']},  Episodes: ${item['number_of_episodes']}\n',
          style: const TextStyle(fontSize: 16),
        ),
        Text(
          'Description: ${item['overview'] ?? "N/A"}'
        )
      ],
    );
  }

  Widget _buildGamesDetails() {
    print(item);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Image.network(
          item['background_image'] ?? '',
          width: double.infinity,
          fit: BoxFit.cover,
        ),
        const SizedBox(height: 16),
        Text(
          'Release Date: ${item['released'] ?? "Unknown"}\n'
          'Platforms: ${(item['platforms'] ?? ['Unknown']).join(", ")}\n'
          'Genres: ${item['genre']?.map((genre) => genre['name'])?.join(", ") ?? "Unknown"}\n',
          style: const TextStyle(fontSize: 16),
        ),
      ],
    );
  }
}
